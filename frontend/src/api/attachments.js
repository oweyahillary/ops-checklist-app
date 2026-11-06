/**
 * api/attachments.js
 *
 * Photo upload/fetch. Uploads are multipart (apiUpload), and image fetches
 * return an object URL because an <img src> can't send the Authorization
 * header the endpoint requires. In local mode both go to the device store.
 */

import { apiBlob, apiUpload } from './client';

/**
 * uploadPhoto(file, token) -> Promise<{ id, byteSize }>
 * Throws an Error with `.status` on failure (e.g. 400 too large / not an image).
 */
export function uploadPhoto(file, token) {
  return apiUpload('/attachments', 'photo', file, token);
}

/**
 * fetchPhotoUrl(id, token) -> Promise<string>  (an object URL)
 * Caller must URL.revokeObjectURL() it when done to avoid leaks.
 */
export async function fetchPhotoUrl(id, token) {
  const blob = await apiBlob(`/attachments/${id}`, token, 'Could not load photo');
  return URL.createObjectURL(blob);
}
