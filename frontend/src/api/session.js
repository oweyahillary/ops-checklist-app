/**
 * api/session.js
 *
 * Bridges the API layer and the auth context for session expiry. When an
 * authenticated request comes back 401 (token expired or invalid), the API
 * modules call reportUnauthorized(), and AuthContext — which registered its
 * logout via setUnauthorizedHandler() — clears the session so the app falls
 * back to the login screen instead of stranding the user on a dead page.
 */

let onUnauthorized = null;

/** AuthContext registers its logout here. */
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

/** Called by the API layer on a 401 from an authenticated request. */
export function reportUnauthorized() {
  if (onUnauthorized) onUnauthorized();
}
