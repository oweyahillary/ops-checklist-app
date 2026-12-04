/**
 * api/device.js — local-mode only: first-run setup, on-device backups and
 * the link to a server (sync).
 */

import { apiRequest } from './client';

/** fetchSetupStatus() -> { needsSetup } — true on a fresh install (no users yet). */
export function fetchSetupStatus() {
  return apiRequest('/setup/status');
}

/** runSetup({ name, pin, storeName }) -> { token, user } — creates the first admin + store. */
export function runSetup(body) {
  return apiRequest('/setup', { method: 'POST', body });
}

/** exportBackup() -> Promise<Blob> — the whole on-device database as a .tar.gz. */
export async function exportBackup() {
  const { exportDataDir } = await import('../local/db.js');
  return exportDataDir();
}

/** restoreBackup(file) — replaces ALL data on this device with the backup. Reload after. */
export async function restoreBackup(file) {
  const { replaceDataDir } = await import('../local/db.js');
  await replaceDataDir(file);
}

// --- server sync (local/sync.js) ---------------------------------------------

const sync = () => import('../local/sync.js');

/** getSyncStatus() -> { linked, serverUrl, lastSyncAt, pending, running, lastError, lastResult } */
export async function getSyncStatus() {
  return (await sync()).getSyncStatus();
}

/** syncNow() -> result | null (null = failed; see status.lastError) */
export async function syncNow() {
  return (await sync()).syncNow();
}

/** linkDevice({ serverUrl, pin }) — replaces this phone's data with the server's. Reload after. */
export async function linkDevice(args) {
  return (await sync()).linkDevice(args);
}

/** autoLink() — first launch: link to the built-in server (no PIN) and download its data. */
export async function autoLink() {
  return (await sync()).autoLink();
}

/** unlinkDevice() — stop syncing; data on the phone stays. */
export async function unlinkDevice() {
  return (await sync()).unlinkDevice();
}

/** onSyncChange(fn) -> Promise<unsubscribe> */
export async function onSyncChange(fn) {
  return (await sync()).onSyncChange(fn);
}
