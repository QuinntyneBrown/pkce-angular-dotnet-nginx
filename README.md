# pkce-angular-dotnet-nginx

A **runnable reference implementation** of the OAuth 2.0 / OpenID Connect
**Authorization Code Flow with PKCE**, wired up end-to-end:

| Layer | Tech | Role |
|-------|------|------|
| Identity Provider | **Keycloak 26** | Hosted login page, issues JWTs (stands in for Okta — see [docs/OKTA.md](docs/OKTA.md)) |
| Frontend | **Angular 17.2.2** (standalone, `angular-oauth2-oidc`) | Public OIDC client; runs the PKCE dance in the browser |
| Web server | **nginx** | Serves the built SPA **and** reverse-proxies `/api` to the backend |
| Backend | **.NET 8** minimal API | Validates the Bearer JWT against Keycloak's JWKS |
| Orchestration | **Docker Compose** | One command brings the whole thing up |

> **Why Keycloak and not Okta?** Okta needs a cloud account and manual app
> registration, so it can't be fully containerized / run offline. Keycloak is a
> standards-compliant OIDC provider that runs locally in Docker with the realm,
> client, and a demo user **pre-seeded** — so `docker compose up` gives you a
> real hosted login page with zero setup. The flow is identical to Okta; swapping
> is a config change documented in [docs/OKTA.md](docs/OKTA.md).

---

## What you'll see

1. Open <http://localhost:4200> → you're **immediately redirected to Keycloak's hosted login page**.
2. Sign in with the seeded user **`demo` / `demo`**.
3. You're redirected back to the Angular SPA, now authenticated.
4. The SPA displays your **ID token claims**, the **access token (JWT)**, and lets you
   **call the protected .NET API** — which validates that same JWT.

---

## Prerequisites

- **Docker Desktop** (Windows/macOS) or Docker Engine + Compose v2 (Linux).
  That's it — Node and the .NET SDK are only needed if you want to run a piece
  outside Docker. Everything builds inside containers.

---

## Quick start

```bash
docker compose up --build
```

Wait ~30–60s on first run (Keycloak imports the realm; Angular and .NET build).
Then open:

| URL | What |
|-----|------|
| <http://localhost:4200> | The Angular SPA (start here) |
| <http://host.docker.internal:8080> | Keycloak admin console (`admin` / `admin`) |
| <http://localhost:8081/swagger> | Swagger UI for the .NET API (paste a token to try it) |

**Log in with:** username `demo`, password `demo`.

To stop: `Ctrl+C`, then `docker compose down`.

---

## Where is the JWT?

The access token (a JWT) is available in **three** observable places:

1. **In the browser / SPA** — section 2 of the home page shows the raw token and
   its decoded payload. Programmatically it's `OAuthService.getAccessToken()`.
2. **On the wire** — every request to `/api/*` carries it as
   `Authorization: Bearer <jwt>` (added automatically by `angular-oauth2-oidc`).
3. **Validated by the API** — `GET /api/me` returns the claims the .NET backend
   extracted *after* cryptographically validating the token.

---

## How the PKCE flow works here

```
 Browser (SPA @ localhost:4200)        Keycloak (@ host.docker.internal:8080)        .NET API
        │                                          │                                    │
   (1)  │  GET /  → no token → guard fires         │                                    │
   (2)  │  redirect to /authorize?code_challenge=… │                                    │
        │─────────────────────────────────────────▶  hosted login page                 │
   (3)  │              user signs in (demo/demo)   │                                    │
   (4)  │  302 back to /?code=AUTH_CODE            │                                    │
        │◀─────────────────────────────────────────                                    │
   (5)  │  POST /token  code + code_verifier (PKCE)│                                    │
        │─────────────────────────────────────────▶  verifies challenge, returns       │
   (6)  │            id_token + access_token (JWT) │                                    │
        │◀─────────────────────────────────────────                                    │
   (7)  │  GET /api/me  Authorization: Bearer JWT  │                                    │
        │──────────────(via nginx)──────────────────────────────────────────────────▶ │
   (8)  │                                          │   validate sig via JWKS + iss/aud  │
   (9)  │                claims JSON               │◀───────────────────────────────────│
        │◀───────────────────────────────────────────────────────────────────────────│
```

PKCE means the browser generates a random `code_verifier`, sends only its SHA-256
hash (`code_challenge`, method **S256**) on the authorize request, and proves
possession of the verifier on the token request. No client secret is needed or
stored — which is exactly why it's the correct flow for SPAs.

Detailed walkthrough: [docs/PKCE-FLOW.md](docs/PKCE-FLOW.md).

---

## The `host.docker.internal` detail (important)

Keycloak is reached at **`http://host.docker.internal:8080`** by *both* the
browser and the API container — on purpose. The JWT's `iss` claim and the JWKS
URL must be byte-for-byte identical in both places or token validation fails.
`localhost` would mean "the browser" in one context and "the container itself" in
another. `host.docker.internal` resolves to the host from both. See
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and
[docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

> On Linux, the compose file adds `host.docker.internal:host-gateway` for the
> containers. If your **browser** can't resolve it, add
> `127.0.0.1 host.docker.internal` to your hosts file.

---

## Project layout

```
.
├── docker-compose.yml          # the whole stack
├── keycloak/
│   └── realm-export.json       # realm + angular-spa client + demo user + audience mapper
├── api/                        # .NET 8 minimal API (JWT validation)
│   ├── Program.cs
│   ├── Pkce.Api.csproj
│   └── Dockerfile
├── spa/                        # Angular 17.2.2 SPA
│   ├── src/app/app.config.ts   # OIDC + PKCE bootstrap (APP_INITIALIZER)
│   ├── src/app/auth/auth.guard.ts
│   ├── src/app/home/home.component.ts
│   ├── src/assets/config.json  # runtime OIDC config (swap IdP without rebuild)
│   ├── nginx/default.conf      # SPA fallback + /api reverse proxy
│   └── Dockerfile              # node build → nginx serve
└── docs/                       # architecture, flow, Okta swap, troubleshooting
```

---

## Running pieces outside Docker (optional)

You can keep Keycloak in Docker and run the app locally for faster iteration:

```bash
# Terminal 1 — just Keycloak
docker compose up keycloak

# Terminal 2 — the API
cd api && dotnet run        # → http://localhost:8081/swagger

# Terminal 3 — the SPA (dev server with proxy to the API)
cd spa && npm install && npm start   # → http://localhost:4200
```

For `npm start` to reach the API you'll want a dev proxy; the containerized nginx
already does this, so the simplest full demo remains `docker compose up`.

---

## Swap Keycloak → Okta (or Auth0, Entra ID, …)

The SPA reads its OIDC settings from `assets/config.json` at runtime and the API
reads `Oidc:Authority` / `Oidc:Audience` from config — so switching providers is
configuration, not code. Step-by-step: [docs/OKTA.md](docs/OKTA.md).

---

## ⚠️ This is a local reference, not production

- HTTP everywhere (no TLS); `requireHttps` is disabled in the SPA and
  `RequireHttpsMetadata=false` in the API. **Use HTTPS in production.**
- Keycloak runs in `start-dev` with an ephemeral H2 database — data is lost on
  `down`. Use `start` + a real database (Postgres) for anything real.
- Admin/demo credentials are hard-coded for convenience.
- Tokens are held in the library's default storage (`localStorage`). For
  hardened SPAs consider a Backend-for-Frontend (BFF) pattern with HTTP-only
  cookies. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#production-hardening).

---

## License

MIT — use it as a starting point for your own work.
