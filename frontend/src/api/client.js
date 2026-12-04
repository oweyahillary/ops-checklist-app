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
//
// Local mode (the Android app, see src/config.js): the same paths are answered
// on the device by local/router.js instead of over the network, so every
// api/*.js module and screen works unchanged in both modes.
import { reportUnauthorized } from './session';
import { IS_LOCAL, API_BASE_URL as BASE_URL } from '../config';

let localRouter = null;
async function local(method, path, { body, token } = {}) {
  if (!localRouter) localRouter = await import('../local/router.js');
  try {
    const out = await localRouter.localRequest(method, path, { body, token });
    // A change on this phone: send it to the server soon (if linked).
    if (method !== 'GET') import('../local/sync.js').then((m) => m.scheduleSync()).catch(() => {});
    return out;
  } catch (err) {
    if (err.status === 401 && token) reportUnauthorized();
    throw err;
  }
}

/** apiBlob(path, token) -> Promise<Blob> — binary GET (PDFs, photos). */
export async function apiBlob(path, token, errorMessage = 'Request failed') {
  if (IS_LOCAL) return local('GET', path, { token });
  const res = await fetch(`${BASE_URL}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401) reportUnauthorized();
  if (!res.ok) throw new Error(errorMessage);
  return res.blob();
}

/** apiUpload(path, field, file, token) -> Promise<any> — multipart POST (photos). */
export async function apiUpload(path, field, file, token) {
  if (IS_LOCAL) return local('POST', path, { body: file, token });
  const form = new FormData();
  form.append(field, file, file.name || 'upload');
  const res = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!res.ok) {
    if (res.status === 401) reportUnauthorized();
    const data = await res.json().catch(() => ({}));
    const err = new Error(data.error || 'Upload failed');
    err.status = res.status;
    throw err;
  }
  return res.json();
}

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
  if (IS_LOCAL) return local(method, path, { body, token });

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
