/**
 * api/client.js
 *
 * Thin fetch wrapper shared by every api/*.js module. Attaches the auth
 * token automatically and normalizes error handling so callers don't
 * repeat try/catch + JSON parsing everywhere.
 */

// Same-origin by default: the API is served from the same host as this app
// (Express serves the built frontend on Render). In local dev, Vite proxies
// '/api' to the backend on :4000 (see vite.config.js). Override with
// VITE_API_BASE_URL only if the API lives on a different host.
import { reportUnauthorized } from './session';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

/**
 * apiRequest(path, { method, body, token })
 *   Params:  path (string) — e.g. '/auth/login'
 *            options.method (string, default 'GET')
 *            options.body (object, optional) — JSON-serialized if present
 *            options.token (string, optional) — Bearer token to attach
 *   Returns: Promise<any> — parsed JSON response body
 *   Throws:  Error with `.status` (number) and `.data` (parsed error body)
 *            set, so callers can branch on status (e.g. 409 = duplicate
 *            submission, 401 = bad PIN / expired token).
 *   Purpose: Single place that knows how to talk to the backend. Every
 *            other api/ file calls this instead of using fetch directly.
 */
export async function apiRequest(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    // An authenticated request that comes back 401 means the session expired
    // (or the token is invalid) — bounce the user back to login. The `token`
    // guard avoids treating a wrong-PIN login (also 401, but tokenless) as an
    // expired session.
    if (res.status === 401 && token) reportUnauthorized();
    const err = new Error((data && data.error) || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}
