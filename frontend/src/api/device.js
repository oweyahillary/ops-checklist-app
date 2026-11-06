/**
 * api/device.js — local-mode only: first-run setup and on-device backups.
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
