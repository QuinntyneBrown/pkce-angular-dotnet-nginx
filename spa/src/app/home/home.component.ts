import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { OAuthService } from 'angular-oauth2-oidc';

interface ApiResult {
  endpoint: string;
  status: 'ok' | 'error';
  body: unknown;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule],
  styles: [`
    .wrap { max-width: 960px; margin: 0 auto; padding: 2rem 1.25rem 4rem; }
    header { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
    h1 { font-size: 1.4rem; margin: 0; }
    .who { color: var(--muted); margin: 0.25rem 0 0; }
    .badge { display: inline-block; background: var(--accent-2); color: #052e16; font-weight: 700;
             border-radius: 999px; padding: 0.15rem 0.7rem; font-size: 0.8rem; }
    section { background: var(--panel); border: 1px solid var(--border); border-radius: 12px;
              padding: 1.1rem 1.25rem; margin-top: 1.25rem; }
    section h2 { font-size: 1rem; margin: 0 0 0.75rem; color: var(--accent); }
    .row { display: flex; gap: 0.6rem; flex-wrap: wrap; }
    .token { word-break: break-all; }
    .hint { color: var(--muted); font-size: 0.85rem; margin: 0 0 0.6rem; }
  `],
  template: `
  <div class="wrap">
    <header>
      <div>
        <h1>🔐 PKCE Reference — Angular + .NET + Keycloak</h1>
        <p class="who">
          Signed in as <strong>{{ username() }}</strong>
          <span class="badge">authenticated</span>
        </p>
      </div>
      <button class="secondary" (click)="logout()">Sign out</button>
    </header>

    <section>
      <h2>1 · ID token claims (who you are)</h2>
      <p class="hint">Decoded from the id_token the SPA received from Keycloak.</p>
      <pre>{{ idClaims() | json }}</pre>
    </section>

    <section>
      <h2>2 · Access token (the JWT sent to the API)</h2>
      <p class="hint">
        This Bearer token is attached automatically to every <code>/api</code> call.
        Paste it into <a href="https://jwt.io" target="_blank" rel="noopener">jwt.io</a> to inspect it.
      </p>
      <div class="row" style="margin-bottom: 0.6rem;">
        <button (click)="copyAccessToken()">Copy raw token</button>
      </div>
      <pre class="token">{{ accessToken() }}</pre>
      <p class="hint" style="margin-top:0.6rem;">Decoded payload:</p>
      <pre>{{ accessTokenClaims() | json }}</pre>
    </section>

    <section>
      <h2>3 · Call the protected .NET API</h2>
      <p class="hint">
        Goes to <code>/api/...</code> on this same origin; nginx proxies it to the
        .NET container, which validates the JWT against Keycloak's JWKS.
      </p>
      <div class="row">
        <button (click)="call('/api/me')">GET /api/me</button>
        <button (click)="call('/api/weatherforecast')">GET /api/weatherforecast</button>
        <button class="secondary" (click)="call('/api/health')">GET /api/health (anon)</button>
      </div>
      @if (result(); as r) {
        <p class="hint" style="margin-top: 0.9rem;">
          <strong>{{ r.endpoint }}</strong> — {{ r.status === 'ok' ? '200 OK' : 'error' }}
        </p>
        <pre>{{ r.body | json }}</pre>
      }
    </section>
  </div>
  `,
})
export class HomeComponent implements OnInit {
  private readonly oauth = inject(OAuthService);
  private readonly http = inject(HttpClient);

  readonly username = signal<string>('');
  readonly idClaims = signal<Record<string, unknown> | null>(null);
  readonly accessToken = signal<string>('');
  readonly accessTokenClaims = signal<Record<string, unknown> | null>(null);
  readonly result = signal<ApiResult | null>(null);

  ngOnInit(): void {
    const claims = this.oauth.getIdentityClaims() as Record<string, unknown> | null;
    this.idClaims.set(claims);
    this.username.set(
      (claims?.['preferred_username'] as string) ??
      (claims?.['name'] as string) ??
      'unknown',
    );

    const token = this.oauth.getAccessToken() ?? '';
    this.accessToken.set(token);
    this.accessTokenClaims.set(this.decodeJwt(token));
  }

  call(endpoint: string): void {
    this.http.get(endpoint).subscribe({
      next: (body) => this.result.set({ endpoint, status: 'ok', body }),
      error: (err) =>
        this.result.set({
          endpoint,
          status: 'error',
          body: { message: err?.message, status: err?.status, detail: err?.error },
        }),
    });
  }

  copyAccessToken(): void {
    void navigator.clipboard?.writeText(this.accessToken());
  }

  logout(): void {
    // Ends the Keycloak session too (RP-initiated logout), then returns here.
    this.oauth.logOut();
  }

  /** Minimal client-side JWT payload decode, for display only. */
  private decodeJwt(token: string): Record<string, unknown> | null {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    try {
      const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const json = decodeURIComponent(
        atob(payload)
          .split('')
          .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
          .join(''),
      );
      return JSON.parse(json);
    } catch {
      return null;
    }
  }
}
