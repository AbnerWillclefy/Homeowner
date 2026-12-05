import { createApiClient } from "../../../shared/auth/client";
import { browserStorage, createSessionStore } from "../../../shared/auth/session";
import { refreshSession } from "../auth/cognito";
import { config } from "../config";

export { createApiClient, NotSignedIn, RefreshUnavailable } from "../../../shared/auth/client";
export { createSessionStore } from "../../../shared/auth/session";
export type { Session, SessionStore, StorageLike } from "../../../shared/auth/session";

/** The admin-prefixed key, so it can never collide with the PWA's keys if both ever ran on one origin. */
const SESSION_KEY = "admin.session";

export const browserSession = createSessionStore(browserStorage, SESSION_KEY);

export const apiClient = createApiClient({
  baseUrl: config.apiUrl,
  session: browserSession,
  refresh: refreshSession,
  now: Date.now,
});
