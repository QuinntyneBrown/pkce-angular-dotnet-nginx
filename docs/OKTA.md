# Swapping Keycloak for Okta (or Auth0 / Entra ID)

The flow in this repo is standard OIDC Authorization Code + PKCE, so any
compliant provider works. Only **configuration** changes — no code.

## What stays the same
- Angular SPA, nginx, and the .NET API.
- The public-client + PKCE model (no client secret in the browser).

The flow is identical to the Keycloak one — only the issuer, client ID, and
audience differ. The same SPA and API images run against Okta unchanged:

![IdP swap (Okta) sequence](diagrams/okta-swap-flow.png)

> Diagram source: [`diagrams/okta-swap-flow.puml`](diagrams/okta-swap-flow.puml).

## Okta setup

1. **Create a free Okta developer org**: <https://developer.okta.com/signup/>.
   Your org URL looks like `https://dev-12345678.okta.com`.

2. **Create an app integration**
   - Sign-in method: **OIDC - OpenID Connect**
   - Application type: **Single-Page Application (SPA)**
   - Grant type: **Authorization Code** (PKCE is implied/required for SPA)
   - **Sign-in redirect URIs**: `http://localhost:4200/`
   - **Sign-out redirect URIs**: `http://localhost:4200/`
   - **Trusted Origins (CORS)**: add `http://localhost:4200`
   - Save and copy the **Client ID**.

3. **Add an API authorization server / audience** (so the access token is a JWT
   your .NET API can validate):
   - Okta → Security → API → Authorization Servers. Use the `default` server (or
     create one). Note its **Issuer URI**, e.g.
     `https://dev-12345678.okta.com/oauth2/default`.
   - Its **Audience** (e.g. `api://default`) becomes the API's `ValidAudience`.

## Point the SPA at Okta

Edit `spa/src/assets/config.json` (or mount an override — see the commented
volume in `docker-compose.yml`):

```json
{
  "issuer": "https://dev-12345678.okta.com/oauth2/default",
  "clientId": "<your-okta-spa-client-id>",
  "scope": "openid profile email",
  "apiBaseUrl": "/api"
}
```

> Okta serves over HTTPS, so the SPA's `requireHttps` is satisfied automatically.

## Point the API at Okta

Override the two env vars in `docker-compose.yml` (service `api`):

```yaml
environment:
  Oidc__Authority: https://dev-12345678.okta.com/oauth2/default
  Oidc__Audience: api://default
```

Because Okta is reachable over the public internet, you can **remove** the
`host.docker.internal` `extra_hosts` line from the `api` service — the container
resolves Okta normally. Also set `RequireHttpsMetadata` back to `true` in
`Program.cs` for a real (HTTPS) provider.

## Rebuild / restart

```bash
docker compose up -d --build web api
```

That's it — clicking sign-in now lands on Okta's hosted login page instead of
Keycloak's. The same applies to **Auth0** (issuer `https://<tenant>.auth0.com/`,
set an API `audience`) and **Microsoft Entra ID** (issuer
`https://login.microsoftonline.com/<tenant>/v2.0`).
