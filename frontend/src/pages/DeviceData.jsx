/**
 * pages/DeviceData.jsx — admin "Sync" tab (local mode only).
 *
 * Sync: link this phone to the company server (or see how the link is doing,
 * sync now, disconnect). A linked phone's data is also kept on the server.
 *
 * Backup: all data lives on this phone, so an UNlinked phone that's lost or
 * reset loses its history unless it's backed up. Export writes the whole database to one .tar.gz and
 * opens the share sheet (save to Drive, email it, WhatsApp it to yourself).
 * Restore replaces everything on this device with a chosen backup file.
 *
 * Photos are files outside the database and are NOT in the backup — the
 * records, scores and comments are.
 */

import { useEffect, useState } from 'react';
import { exportBackup, restoreBackup, getSyncStatus, syncNow, unlinkDevice, onSyncChange } from '../api/device';
import ConnectServer from '../components/ConnectServer';
import { triggerDownload } from '../utils/ui';

function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function ago(iso) {
  if (!iso) return 'never';
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleString();
}

function resultText(r) {
  if (!r) return null;
  const parts = [`sent ${r.pushed}`, `received ${r.pulled}`];
  if (r.duplicates) parts.push(`${r.duplicates} checklist(s) were already submitted on another device — kept the server’s copy`);
  if (r.failed) parts.push(`${r.failed} change(s) couldn’t sync and will be retried`);
  return `Last sync: ${parts.join(' · ')}`;
}

function SyncSection() {
  const [status, setStatus] = useState(null);
  const [connecting, setConnecting] = useState(false);

  const refresh = () => getSyncStatus().then(setStatus).catch(() => {});
  useEffect(() => {
    refresh();
    let off = () => {};
    onSyncChange(refresh).then((u) => (off = u));
    const t = setInterval(refresh, 30000);
    return () => {
      off();
      clearInterval(t);
    };
  }, []);

  if (!status) return <p className="loading-text">Loading…</p>;

  if (!status.linked) {
    return (
      <div className="user-list">
        <div className="user-row sync-card">
          <div style={{ width: '100%' }}>
            <span className="user-name">Not connected to a server</span>
            <p className="loading-text" style={{ margin: '4px 0 0' }}>
              Connect to share stores, staff and checklists with the website and other phones. The phone keeps working
              offline and syncs whenever it has signal.
            </p>
            {connecting ? (
              <ConnectServer replacing onDone={() => window.location.reload()} />
            ) : (
              <button className="btn-submit-checklist" style={{ marginTop: 10 }} onClick={() => setConnecting(true)}>
                Connect to server
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  async function disconnect() {
    const warn = status.pending
      ? `\n\n${status.pending} change(s) on this phone haven’t reached the server yet and won’t be sent.`
      : '';
    if (!window.confirm(`Disconnect this phone from the server?\n\nThe data on the phone stays, but it will stop syncing.${warn}`)) return;
    await unlinkDevice();
    refresh();
  }

  return (
    <div className="user-list">
      <div className="user-row sync-card">
        <div>
          <span className="user-name">
            <span className={`sync-dot ${status.lastError ? 'sync-dot--err' : 'sync-dot--ok'}`} /> Connected to{' '}
            {(status.serverUrl || '').replace(/^https?:\/\//, '')}
          </span>
          <p className="loading-text" style={{ margin: '4px 0 0' }}>
            {status.running ? 'Syncing…' : `Last synced ${ago(status.lastSyncAt)}`}
            {status.pending ? ` · ${status.pending} change(s) waiting to send` : ' · everything sent'}
          </p>
          {status.lastError && <p className="pinpad-error" style={{ textAlign: 'left', margin: '6px 0 0' }}>{status.lastError}</p>}
          {!status.lastError && status.lastResult && (
            <p className="loading-text" style={{ margin: '4px 0 0' }}>{resultText(status.lastResult)}</p>
          )}
        </div>
        <div className="manage-item-actions">
          <button className="btn-submit-checklist" onClick={() => syncNow().then(refresh)} disabled={status.running}>
            {status.running ? 'Syncing…' : 'Sync now'}
          </button>
          <button className="icon-btn" onClick={disconnect} disabled={status.running}>
            Disconnect
          </button>
        </div>
      </div>
    </div>
  );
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
        <h2 className="dash-heading">Sync</h2>
      </div>
      <SyncSection />

      <div className="manage-head" style={{ marginTop: 24 }}>
        <h2 className="dash-heading">Backup</h2>
      </div>

      <p className="login-hint" style={{ textAlign: 'left' }}>
        Everything is stored on this phone (and on the server too, when connected). If this phone isn’t connected,
        back up regularly so a lost or reset phone doesn’t lose your history. Backups include stores, users, checklists, answers, scores and comments — <strong>not photos</strong>.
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
