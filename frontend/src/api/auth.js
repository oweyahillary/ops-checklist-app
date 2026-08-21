/**
 * api/auth.js
 *
 * Wraps the three /api/auth endpoints from backend/src/routes/auth.js.
 */

import { apiRequest } from './client';

/** fetchOutlets() -> Promise<[{id, name}]> — login step 1 */
export function fetchOutlets() {
  return apiRequest('/auth/outlets');
}

/** fetchOutletUsers(outletId) -> Promise<[{id, name, role}]> — login step 2 */
export function fetchOutletUsers(outletId) {
  return apiRequest(`/auth/outlets/${outletId}/users`);
}

/**
 * login(pin) -> Promise<{token, user: {id, name, role, outletId}}>
 * PIN-only login — the PIN alone identifies the user. Throws (via apiRequest)
 * with status 401 on an unrecognized PIN.
 */
export function login(pin) {
  return apiRequest('/auth/login', { method: 'POST', body: { pin } });
}
