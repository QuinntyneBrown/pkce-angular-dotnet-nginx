import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

/** Runtime configuration loaded from /assets/config.json (overridable at deploy time). */
export interface AppRuntimeConfig {
  /** OIDC issuer URL, e.g. http://host.docker.internal:8080/realms/pkce-demo */
  issuer: string;
  /** Public client id registered in the IdP. */
  clientId: string;
  /** OIDC scopes to request. */
  scope?: string;
  /** Base path the SPA calls for the protected API. */
  apiBaseUrl?: string;
}

/**
 * Loads OIDC settings at startup from a static JSON file instead of baking them
 * into the bundle. This lets you point the SAME built image at Keycloak, Okta,
 * Auth0, etc. by editing/mounting one file — no rebuild required.
 */
@Injectable({ providedIn: 'root' })
export class AppConfigService {
  private readonly http = inject(HttpClient);
  private loaded?: AppRuntimeConfig;

  get config(): AppRuntimeConfig {
    if (!this.loaded) {
      throw new Error('AppConfigService.load() must finish before reading config.');
    }
    return this.loaded;
  }

  async load(): Promise<AppRuntimeConfig> {
    this.loaded = await firstValueFrom(
      this.http.get<AppRuntimeConfig>('/assets/config.json'),
    );
    return this.loaded;
  }
}
