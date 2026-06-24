import { ApplicationConfig, APP_INITIALIZER } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { OAuthService, provideOAuthClient, AuthConfig } from 'angular-oauth2-oidc';

import { routes } from './app.routes';
import { AppConfigService } from './core/app-config.service';

/**
 * APP_INITIALIZER runs BEFORE the app renders or the router activates. We:
 *   1. fetch runtime config (issuer, clientId),
 *   2. configure angular-oauth2-oidc for Authorization Code Flow + PKCE,
 *   3. load the OIDC discovery document and process any auth-code in the URL.
 *
 * Because this awaits, by the time the route guard runs we already know whether
 * the user has a valid token.
 */
function initAuthFactory(appConfig: AppConfigService, oauth: OAuthService) {
  return async (): Promise<void> => {
    const cfg = await appConfig.load();

    const authConfig: AuthConfig = {
      issuer: cfg.issuer,
      clientId: cfg.clientId,
      // The IdP redirects the browser back here after login.
      redirectUri: window.location.origin + '/',
      postLogoutRedirectUri: window.location.origin + '/',
      responseType: 'code',            // Authorization Code Flow...
      // ...with PKCE (enabled by default for code flow in this library; S256).
      scope: cfg.scope ?? 'openid profile email',
      requireHttps: false,             // local dev uses http; DO NOT do this in prod
      showDebugInformation: true,
      // Keycloak supports refresh tokens for public clients; keep the session fresh.
      useSilentRefresh: false,
    };

    oauth.configure(authConfig);
    oauth.setupAutomaticSilentRefresh();
    await oauth.loadDiscoveryDocumentAndTryLogin();
  };
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideRouter(routes),
    provideHttpClient(withInterceptorsFromDi()),
    // Auto-attaches the access token as a Bearer header on calls to /api.
    provideOAuthClient({
      resourceServer: {
        allowedUrls: ['/api', window.location.origin + '/api'],
        sendAccessToken: true,
      },
    }),
    {
      provide: APP_INITIALIZER,
      useFactory: initAuthFactory,
      deps: [AppConfigService, OAuthService],
      multi: true,
    },
  ],
};
