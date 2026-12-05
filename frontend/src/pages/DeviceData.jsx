/**
 * pages/DeviceData.jsx — the Android app's "More" tab (admins; local mode only).
 *
 * Who's logged in, then:
 *   Data — server sync status (+ Sync now), email/share a backup, restore one.
 *   Account — fingerprint unlock for the app lock (if the phone has one), log out.
 *   Server — only on a phone set up on its own: connect it to the server.
 *   (No Disconnect button: a linked phone stays linked — too tempting to try.)
 *
 * A linked phone's data is also kept on the server, so it's backed up
 * already. Backups are for phones that aren't linked: Export writes the whole
 * database to one .tar.gz and opens the share sheet (email it to yourself,
 * Drive, WhatsApp). Restore replaces everything on this device with a backup.
 * Photos are files outside the database and are NOT in the backup.
 *
 * Props: onLogout (fn())
 */

import { useEffect, useState } from 'react';
import { exportBackup, restoreBackup, getSyncStatus, syncNow, onSyncChange } from '../api/device';
import { useAuth } from '../context/AuthContext';
import ConnectServer from '../components/ConnectServer';
import { CloudIcon, MailIcon, RestoreIcon, LogoutIcon, SyncIcon, FingerprintIcon } from '../components/Icons';
import { biometricAvailable, biometricEnabled, setBiometricEnabled, verifyBiometric } from '../utils/biometric';
import { triggerDownload } from '../utils/ui';
import { version } from '../../package.json';

function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function ago(iso) {
  if (!iso) return 'not yet';
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleString();
}

function useSyncStatus() {
  const [status, setStatus] = useState(null);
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
  return [status, refresh];
}

function syncLine(status) {
  if (status.history) return 'Downloading past checklists…';
  if (status.running) return 'Syncing…';
  const sent = status.pending ? `${status.pending} change(s) waiting to send` : 'everything sent';
  return `Last synced ${ago(status.lastSyncAt)} · ${sent}`;
}

export default function DeviceData({ onLogout }) {
  const { user } = useAuth();
  const [status, refresh] = useSyncStatus();
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);
  const [connecting, setConnecting] = useState(false);
  const [fingerReady, setFingerReady] = useState(false);
  const [fingerOn, setFingerOn] = useState(biometricEnabled);

  useEffect(() => {
    biometricAvailable().then(setFingerReady);
  }, []);

  async function toggleFinger() {
    if (fingerOn) {
      setBiometricEnabled(false);
      setFingerOn(false);
      return;
    }
    // Prove it works before relying on it.
    if (await verifyBiometric('Confirm to turn on fingerprint unlock')) {
      setBiometricEnabled(true);
      setFingerOn(true);
    }
  }

  async function doExport() {
    setBusy('export');
    setError(null);
    setMessage(null);
    try {
      const blob = await exportBackup();
      await triggerDownload(blob, `ops-checklist-backup-${todayLocal()}.tar.gz`);
      setMessage(`Backup ready (${Math.max(1, Math.round(blob.size / 1024))} KB). Pick Gmail to email it to yourself, or Drive to keep it there.`);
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

  const linked = status && status.linked;
  const initial = (user && user.name ? user.name.trim()[0] : '?').toUpperCase();

  return (
    <div className="more">
      <div className="more-profile">
        <span className="more-avatar" aria-hidden="true">{initial}</span>
        <div>
          <div className="more-name">{user && user.name}</div>
          <div className="more-role">{user && user.role === 'admin' ? 'Administrator' : 'Staff'}</div>
        </div>
      </div>

      <h3 className="list-heading">Data</h3>
      <div className="list-card">
        {status && linked && (
          <div className="list-row">
            <span className={`list-icon ${status.lastError ? 'list-icon--err' : 'list-icon--ok'}`}>
              <CloudIcon />
            </span>
            <div className="list-text">
              <span className="list-title">Backed up to the server</span>
              <span className="list-sub">{syncLine(status)}</span>
              {status.lastError && <span className="list-sub list-sub--err">{status.lastError}</span>}
            </div>
            <button
              className="tonal-btn"
              onClick={() => syncNow().then(refresh)}
              disabled={status.running}
              aria-label="Sync now"
            >
              <SyncIcon size={18} className={status.running ? 'spin' : ''} />
              <span>Sync</span>
            </button>
          </div>
        )}

        <button className="list-row" onClick={doExport} disabled={!!busy}>
          <span className="list-icon">
            <MailIcon />
          </span>
          <span className="list-text">
            <span className="list-title">{busy === 'export' ? 'Preparing backup…' : 'Email or share a backup'}</span>
            <span className="list-sub">Send a copy of all data to your email, Drive or WhatsApp</span>
          </span>
        </button>

        <label className={`list-row ${busy ? 'is-disabled' : ''}`}>
          <span className="list-icon">
            <RestoreIcon />
          </span>
          <span className="list-text">
            <span className="list-title">{busy === 'restore' ? 'Restoring…' : 'Restore from a backup'}</span>
            <span className="list-sub">Replaces all data on this phone with a backup file</span>
          </span>
          <input
            type="file"
            accept=".gz,.tgz,application/gzip,application/x-gzip,application/octet-stream"
            onChange={doRestore}
            disabled={!!busy}
            hidden
          />
        </label>
      </div>
      <p className="list-note">Backups hold stores, staff, checklists, answers and comments — not photos.</p>
      {message && <p className="list-note list-note--ok">{message}</p>}
      {error && <p className="list-note list-note--err">{error}</p>}

      <h3 className="list-heading">Account</h3>
      <div className="list-card">
        {fingerReady && (
          <button className="list-row" onClick={toggleFinger} role="switch" aria-checked={fingerOn}>
            <span className="list-icon">
              <FingerprintIcon />
            </span>
            <span className="list-text">
              <span className="list-title">Unlock with fingerprint</span>
              <span className="list-sub">
                When the app locks, a fingerprint saved on this phone unlocks it. Logging in still needs a PIN.
              </span>
            </span>
            <span className={`switch ${fingerOn ? 'is-on' : ''}`} aria-hidden="true" />
          </button>
        )}
        <button className="list-row" onClick={onLogout}>
          <span className="list-icon">
            <LogoutIcon />
          </span>
          <span className="list-text">
            <span className="list-title">Log out</span>
            <span className="list-sub">Hand the phone to the next person</span>
          </span>
        </button>
      </div>

      {status && !linked && (
        <>
          <h3 className="list-heading">Server</h3>
          <div className="list-card">
            <div className="list-row list-row--block">
              <span className="list-text">
                <span className="list-title">Not connected to a server</span>
                <span className="list-sub">
                  Connect to share stores, staff and checklists with the website and other phones.
                </span>
                {connecting ? (
                  <ConnectServer replacing onDone={() => window.location.reload()} />
                ) : (
                  <button className="tonal-btn" style={{ marginTop: 10 }} onClick={() => setConnecting(true)}>
                    Connect to server
                  </button>
                )}
              </span>
            </div>
          </div>
        </>
      )}

      <p className="more-foot">OPS Checklist · version {version}</p>
    </div>
  );
}
