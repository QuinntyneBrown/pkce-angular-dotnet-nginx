# The PKCE flow, step by step

PKCE = **Proof Key for Code Exchange** (RFC 7636). It hardens the OAuth 2.0
Authorization Code flow for clients that can't keep a secret (SPAs, mobile apps).

## The problem PKCE solves

In the plain Authorization Code flow, the IdP hands the browser a short-lived
`code`, which the client swaps for tokens. A public client (SPA) has no secret to
prove it's the legitimate one swapping that code. If an attacker intercepts the
`code` (malicious browser extension, redirect hijack), they could redeem it.

## The PKCE fix

The client invents a high-entropy random string per login:

- `code_verifier` — the secret, kept in the browser only.
- `code_challenge` = `BASE64URL(SHA256(code_verifier))`, sent on the authorize
  request with `code_challenge_method=S256`.

At the end, the client must present the original `code_verifier` to redeem the
code. The IdP hashes it and compares to the challenge it stored. An intercepted
`code` is useless without the matching verifier.

## End-to-end in this repo

The full flow, from the guard firing to the API returning validated claims:

![PKCE Authorization Code flow sequence](diagrams/pkce-flow.png)

> Diagram source: [`diagrams/pkce-flow.puml`](diagrams/pkce-flow.puml). Regenerate with
> `java -jar plantuml.jar -tpng diagrams/pkce-flow.puml`.

### 1. Guard triggers login
`spa/src/app/auth/auth.guard.ts` runs on route `/`. No valid token →
`oauth.initCodeFlow()`.

### 2. Library builds the authorize URL
`angular-oauth2-oidc` generates `code_verifier` + `code_challenge` (S256) and
redirects the browser to:

```
http://host.docker.internal:8080/realms/pkce-demo/protocol/openid-connect/auth
  ?response_type=code
  &client_id=angular-spa
  &redirect_uri=http://localhost:4200/
  &scope=openid profile email
  &code_challenge=<BASE64URL-SHA256>
  &code_challenge_method=S256
  &state=<random>
  &nonce=<random>
```

### 3. User authenticates
Keycloak shows its hosted login page. User enters `demo` / `demo`. Keycloak also
enforces `pkce.code.challenge.method=S256` on this client (set in the realm
export) — it will reject an authorize request that lacks a challenge.

### 4. Redirect back with a code
```
http://localhost:4200/?code=<AUTH_CODE>&state=<random>&session_state=…
```

### 5. Code → token exchange (the PKCE proof)
On startup, `loadDiscoveryDocumentAndTryLogin()` sees the `code` and POSTs to the
token endpoint:

```
POST /realms/pkce-demo/protocol/openid-connect/token
  grant_type=authorization_code
  code=<AUTH_CODE>
  redirect_uri=http://localhost:4200/
  client_id=angular-spa
  code_verifier=<the original secret>     ← PKCE proof, no client_secret
```

Keycloak recomputes `SHA256(code_verifier)`, checks it equals the stored
`code_challenge`, and only then returns tokens.

### 6. Tokens returned
```jsonc
{
  "access_token": "eyJ...",   // JWT — sent to the .NET API
  "id_token": "eyJ...",       // JWT — who the user is (claims shown in the SPA)
  "refresh_token": "eyJ...",  // used by setupAutomaticSilentRefresh()
  "token_type": "Bearer",
  "expires_in": 300
}
```

### 7–9. Calling the protected API
The SPA calls `GET /api/me`. The library's resource-server interceptor attaches
`Authorization: Bearer <access_token>` (configured via `allowedUrls: ['/api']`).
nginx proxies to the .NET API, which validates signature (JWKS), `iss`, `aud`
(`dotnet-api`), and expiry, then returns the decoded claims.

## Verifying PKCE actually happened

- Open browser DevTools → Network. On the `/token` POST you'll see a
  `code_verifier` form field and **no** `client_secret`.
- On the `/auth` request you'll see `code_challenge` and
  `code_challenge_method=S256`.
- In Keycloak admin → Clients → `angular-spa` → Advanced, "Proof Key for Code
  Exchange Code Challenge Method" is `S256`.
