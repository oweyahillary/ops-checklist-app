/**
 * local/photos.js — photo files on the device.
 *
 * Photo bytes are NOT kept in the database (it lives in IndexedDB, where large
 * blobs make every write slower). They're written as files in the app's
 * private data directory via @capacitor/filesystem; the attachments row keeps
 * storage='file' and object_key = the relative path. Same split the server
 * uses for R2 — a future sync uploads these files to Azure Blob Storage.
 */

import { Filesystem, Directory } from '@capacitor/filesystem';

const ROOT = 'photos';

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** savePhoto(blob) -> Promise<{ key }> — writes the image, returns its path. */
export async function savePhoto(blob) {
  const now = new Date();
  const dir = `${ROOT}/${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}`;
  const key = `${dir}/${crypto.randomUUID()}.jpg`;
  await Filesystem.writeFile({
    path: key,
    data: await blobToBase64(blob),
    directory: Directory.Data,
    recursive: true,
  });
  return { key };
}

/** readPhoto(key) -> Promise<Uint8Array> — the raw image bytes. */
export async function readPhoto(key) {
  const { data } = await Filesystem.readFile({ path: key, directory: Directory.Data });
  if (typeof data === 'string') return base64ToBytes(data);
  return new Uint8Array(await data.arrayBuffer());
}

/** deletePhoto(key) — best effort. */
export async function deletePhoto(key) {
  try {
    await Filesystem.deleteFile({ path: key, directory: Directory.Data });
  } catch {
    /* already gone */
  }
}
