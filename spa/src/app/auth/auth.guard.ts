import { inject } from '@angular/core';
import { CanActivateFn } from '@angular/router';
import { OAuthService } from 'angular-oauth2-oidc';

/**
 * Protects routes. If there is no valid access token, kick off the
 * Authorization Code + PKCE flow, which redirects the browser to the IdP's
 * hosted login page. After login the user lands back on this route with a
 * valid token and the guard lets them through.
 */
export const authGuard: CanActivateFn = () => {
  const oauth = inject(OAuthService);

  if (oauth.hasValidAccessToken()) {
    return true;
  }

  oauth.initCodeFlow();
  return false;
};
