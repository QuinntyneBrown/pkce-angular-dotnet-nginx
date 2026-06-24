# Troubleshooting

## The login page never appears / `host.docker.internal` won't resolve in the browser

- **Docker Desktop (Windows/macOS):** it should resolve automatically. If not,
  add to your hosts file:
  - Windows: `C:\Windows\System32\drivers\etc\hosts`
  - macOS/Linux: `/etc/hosts`
  ```
  127.0.0.1 host.docker.internal
  ```
- Verify Keycloak is up: open <http://host.docker.internal:8080> — you should see
  the Keycloak welcome/admin page.

## `401 Unauthorized` from `/api/me` even though I'm logged in

Check the API container logs: `docker compose logs api`. The `JwtBearer` events
log the exact validation error. The sequence below shows each failure branch and
the log line it produces:

![JWT validation 401 diagnosis sequence](diagrams/jwt-validation-401.png)

> Diagram source: [`diagrams/jwt-validation-401.puml`](diagrams/jwt-validation-401.puml).

Common causes:

| Log message contains | Cause | Fix |
|----------------------|-------|-----|
| `IDX10205: Issuer validation failed` | Token `iss` ≠ API `ValidIssuer` | Both must be `http://host.docker.internal:8080/realms/pkce-demo`. Don't mix in `localhost`. |
| `IDX10214: Audience validation failed` | `aud` missing `dotnet-api` | Ensure the audience mapper exists (realm export) and `Oidc__Audience=dotnet-api`. |
| `Unable to obtain configuration from ...well-known...` | API container can't reach Keycloak | Confirm `extra_hosts: host.docker.internal:host-gateway` on the `api` service and that Keycloak is running. |
| `IDX10223: Lifetime validation failed` | Clock skew / expired | Token lifetime is 5 min; just sign in again. Check host clock. |

## Realm didn't import / login says invalid user

- The realm imports **only on first start** of a fresh Keycloak volume. If you
  changed `keycloak/realm-export.json`, recreate it:
  ```bash
  docker compose down
  docker compose up --build
  ```
  (This stack uses `start-dev` with an ephemeral DB, so `down` clears state.)
- Confirm in the admin console (`admin`/`admin`) that realm **pkce-demo** exists
  with client **angular-spa** and user **demo**.

## CORS error when the SPA calls Keycloak's `/token`

Keycloak rejects the origin. In admin → Clients → `angular-spa`:
- **Web origins** must include `http://localhost:4200`.
- **Valid redirect URIs** must include `http://localhost:4200/*`.
These are pre-set in the realm export; this only bites if you edited them.

## CORS error when the SPA calls `/api`

It shouldn't happen — the SPA calls `/api` on its own origin and nginx proxies
it. If you bypassed nginx and called `http://localhost:8081` directly from the
browser, that's cross-origin; the API allows it via the `dev-cors` policy for
`http://localhost:4200` and `http://localhost:8081` only.

## `npm install` / Angular build fails in Docker

- This reference intentionally ships **without** a `package-lock.json`, so the
  Dockerfile uses `npm install`. If you add a lockfile, switch the Dockerfile to
  `npm ci` for reproducible builds.
- Network hiccups during `npm install` or `dotnet restore`: re-run
  `docker compose build --no-cache web` (or `api`).

## Ports already in use

`4200`, `8080`, or `8081` taken? Edit the `ports:` mappings in
`docker-compose.yml` (left side = host). If you change `4200`, also update the
redirect/web-origin URIs in `keycloak/realm-export.json` and the SPA origin
assumptions, then recreate the stack.

## Keycloak takes a while on first boot

Importing the realm + starting the dev server can take 30–60s. The API may log a
metadata-fetch failure if it gets a request before Keycloak is ready; it
auto-retries, so just reload after Keycloak finishes starting
(`docker compose logs -f keycloak` → wait for "Running the server in development mode").
