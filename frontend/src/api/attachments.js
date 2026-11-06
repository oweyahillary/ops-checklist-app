/**
 * api/attachments.js
 *
 * Photo upload/fetch. Uploads use multipart/form-data (not the JSON
 * apiRequest wrapper), and image fetches return an object URL because an
 * <img src> can't send the Authorization header the endpoint requires.
 */

import { reportUnauthorized } from './session';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

/**
 * uploadPhoto(file, token) -> Promise<{ id, byteSize }>
 * Throws an Error with `.status` on failure (e.g. 400 too large / not an image).
 */
export async function uploadPhoto(file, token) {
  const form = new FormData();
  form.append('photo', file, file.name || 'photo.jpg');
  const res = await fetch(`${BASE_URL}/attachments`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!res.ok) {
    if (res.status === 401) reportUnauthorized();
    let data = {};
    try {
      data = await res.json();
    } catch {
      /* non-JSON error body */
    }
    const err = new Error(data.error || 'Upload failed');
    err.status = res.status;
    throw err;
  }
  return res.json();
}

/**
 * fetchPhotoUrl(id, token) -> Promise<string>  (an object URL)
 * Caller must URL.revokeObjectURL() it when done to avoid leaks.
 */
export async function fetchPhotoUrl(id, token) {
  const res = await fetch(`${BASE_URL}/attachments/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) reportUnauthorized();
  if (!res.ok) throw new Error('Could not load photo');
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
