/**
 * pages/DeviceData.jsx — admin "Backup" tab (local mode only).
 *
 * All data lives on this phone, so a lost/reset phone means lost history
 * unless it's backed up. Export writes the whole database to one .tar.gz and
 * opens the share sheet (save to Drive, email it, WhatsApp it to yourself).
 * Restore replaces everything on this device with a chosen backup file.
 *
 * Photos are files outside the database and are NOT in the backup — the
 * records, scores and comments are.
 */

import { useState } from 'react';
import { exportBackup, restoreBackup } from '../api/device';
import { triggerDownload } from '../utils/ui';

function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function DeviceData() {
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  async function doExport() {
    setBusy('export');
    setError(null);
    setMessage(null);
    try {
      const blob = await exportBackup();
      await triggerDownload(blob, `ops-checklist-backup-${todayLocal()}.tar.gz`);
      setMessage(`Backup created (${Math.max(1, Math.round(blob.size / 1024))} KB). Keep it somewhere safe, like Google Drive.`);
    } catch (err) {
      setError(err.message || 'Backup failed');
    } finally {
      setBusy(null);
    }
  }

  async function doRestore(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const ok = window.confirm(
      'Restore this backup?\n\nEVERYTHING currently on this device (stores, users, checklists, history) will be replaced. This cannot be undone.'
    );
    if (!ok) return;
    setBusy('restore');
    setError(null);
    setMessage(null);
    try {
      await restoreBackup(file);
      try {
        localStorage.removeItem('ops_checklist_session'); // user ids may differ in the backup
      } catch {
        /* ignore */
      }
      window.location.reload();
    } catch (err) {
      setError(`Restore failed — is that an OPS Checklist backup file? (${err.message || err})`);
      setBusy(null);
    }
  }

  return (
    <div className="manage">
      <div className="manage-head">
        <h2 className="dash-heading">Backup</h2>
      </div>

      <p className="login-hint" style={{ textAlign: 'left' }}>
        Everything is stored on this phone only. Back up regularly so a lost or reset phone doesn’t lose your
        history. Backups include stores, users, checklists, answers, scores and comments — <strong>not photos</strong>.
      </p>

      <div className="user-list">
        <div className="user-row">
          <div>
            <span className="user-name">Export backup</span>
            <p className="loading-text" style={{ margin: '4px 0 0' }}>Save a copy of all data to Drive, email or WhatsApp.</p>
          </div>
          <div className="manage-item-actions">
            <button className="btn-submit-checklist" onClick={doExport} disabled={!!busy}>
              {busy === 'export' ? 'Exporting…' : 'Export'}
            </button>
          </div>
        </div>

        <div className="user-row">
          <div>
            <span className="user-name">Restore from backup</span>
            <p className="loading-text" style={{ margin: '4px 0 0' }}>Replaces all data on this device with a backup file.</p>
          </div>
          <div className="manage-item-actions">
            <label className="icon-btn" style={{ cursor: busy ? 'default' : 'pointer' }}>
              {busy === 'restore' ? 'Restoring…' : 'Choose file'}
              <input type="file" accept=".gz,.tgz,application/gzip,application/x-gzip,application/octet-stream" onChange={doRestore} disabled={!!busy} hidden />
            </label>
          </div>
        </div>
      </div>

      {message && <p className="login-hint" style={{ color: '#1e8a5b', textAlign: 'left' }}>{message}</p>}
      {error && <p className="pinpad-error">{error}</p>}
    </div>
  );
}
