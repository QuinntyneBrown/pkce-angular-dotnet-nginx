# Architecture

## Components and ports

| Service | Image / build | Host URL | Internal | Purpose |
|---------|---------------|----------|----------|---------|
| `keycloak` | `quay.io/keycloak/keycloak:26.0` | `http://host.docker.internal:8080` | `keycloak:8080` | OIDC provider, hosted login UI |
| `web` | `spa/Dockerfile` (node → nginx) | `http://localhost:4200` | `web:80` | Serves Angular SPA + proxies `/api` |
| `api` | `api/Dockerfile` (.NET 8) | `http://localhost:8081` | `api:8080` | Protected resource server |

All three share a user-defined bridge network (`pkce`) so they resolve each
other by service name (`api`, `keycloak`, `web`).

## Request topology

```
                         ┌─────────────────────────────────────────┐
                         │              Your machine                │
                         │                                          │
  Browser ──HTTP 4200──▶ │  nginx (web) ──┬── static Angular files  │
     │                   │                └── /api ─▶ api:8080 (.NET)│
     │                   │                              │           │
     │  OIDC (HTTP 8080) │                              │ JWKS      │
     └───────────────────┼──▶ keycloak:8080 ◀──────────┘ (HTTP 8080)│
                         │     (reached as host.docker.internal)    │
                         └─────────────────────────────────────────┘
```

- The **SPA → API** call is **same-origin** (`localhost:4200/api`), so there is
  **no CORS** between them — nginx proxies it server-side.
- The **SPA → Keycloak** calls (discovery, authorize, token) are cross-origin;
  Keycloak permits them via the client's **Web Origins** (`http://localhost:4200`).
- The **API → Keycloak** call (fetch OIDC metadata + JWKS) is server-to-server
  inside Docker, routed to the host via `host.docker.internal`.

## The single-issuer rule

A JWT carries an `iss` (issuer) claim. The API must check that `iss` matches its
configured `Authority`, and it fetches signing keys from the issuer's published
`jwks_uri`. Therefore the issuer string must be **identical** from the browser's
point of view (where the token is minted) and the API's point of view (where it's
validated).

We pin it with `KC_HOSTNAME: http://host.docker.internal:8080`, which forces every
front-channel URL Keycloak emits — including `iss` and `jwks_uri` — to that exact
value. Then:

- the **browser** reaches `host.docker.internal:8080` because Docker Desktop maps
  that name to the host (on Linux, add it to `/etc/hosts`);
- the **api container** reaches the same name via
  `extra_hosts: ["host.docker.internal:host-gateway"]`.

One name, one issuer, no mismatch. This is the most common thing people get wrong
when putting Keycloak + an API behind Docker; see `docs/TROUBLESHOOTING.md`.

## Token validation in the API

`api/Program.cs` configures `AddJwtBearer` with:

- `Authority` = `http://host.docker.internal:8080/realms/pkce-demo` — used to
  download `/.well-known/openid-configuration` and the JWKS (with auto-refresh).
- `ValidIssuer` = same authority.
- `ValidAudience` = `dotnet-api` — present because the realm defines an
  **audience protocol mapper** on the `angular-spa` client that injects
  `"aud": "dotnet-api"` into the access token.
- `ValidateLifetime` = true, with 30s clock skew.
- `NameClaimType` = `preferred_username`, `RoleClaimType` = `roles`.

`RequireHttpsMetadata = false` is set **only** because this is a local HTTP demo.

The API fetches the issuer's metadata and signing keys once, then validates every
incoming Bearer token against them:

![API JWT validation sequence](diagrams/api-token-validation.png)

> Diagram source: [`diagrams/api-token-validation.puml`](diagrams/api-token-validation.puml).

## Why config is loaded at runtime

`spa/src/assets/config.json` is fetched by an `APP_INITIALIZER` before the app
starts. This keeps the IdP issuer/clientId out of the compiled bundle, so the
same built image can target Keycloak, Okta, Auth0, etc. by editing (or
volume-mounting) one JSON file. The compose file has a commented-out volume mount
showing how to override it without rebuilding.

![Runtime config bootstrap sequence](diagrams/runtime-config-load.png)

> Diagram source: [`diagrams/runtime-config-load.puml`](diagrams/runtime-config-load.puml).

## Production hardening

This repo optimizes for "clone and run locally". For production you would:

- **TLS everywhere.** Re-enable `requireHttps` (SPA) and `RequireHttpsMetadata`
  (API). Terminate TLS at nginx / your ingress.
- **Real Keycloak deployment.** Use `start` (not `start-dev`) with a Postgres
  database, proper `KC_HOSTNAME`, and the production reverse-proxy settings.
- **Token storage.** The SPA uses `localStorage` via the library default, which
  is exposed to XSS. For higher assurance, adopt a **Backend-for-Frontend (BFF)**:
  the server holds tokens and the browser gets an HTTP-only session cookie. The
  .NET app here could grow into that BFF.
- **Least-privilege scopes/audiences** and short token lifetimes (already 5 min).
- **Secrets management** for any confidential clients (the SPA itself stays a
  public client — that's correct for PKCE).
