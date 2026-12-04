/**
 * components/ConnectServer.jsx — link this phone to the company server.
 *
 * An admin enters their (server) PIN once; the phone then downloads all
 * stores, staff, checklists and history, and keeps syncing in the background.
 * Used on first-run setup and in the Sync tab.
 *
 * Props:
 *   onDone (fn(result))   — called after a successful link (caller reloads).
 *   replacing (bool)      — this phone already has data that will be replaced.
 */

import { useState } from 'react';
import { linkDevice } from '../api/device';
import { SYNC_SERVER_URL } from '../config';

export default function ConnectServer({ onDone, replacing = false }) {
  const [serverUrl, setServerUrl] = useState(SYNC_SERVER_URL);
  const [editUrl, setEditUrl] = useState(false);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function connect(e) {
    e.preventDefault();
    setError(null);
    if (!/^\d{4}$/.test(pin)) return setError('Enter a 4-digit admin PIN');
    if (
      replacing &&
      !window.confirm(
        'Connect to the server?\n\nEverything on this phone will be REPLACED with the server’s stores, staff and history. Export a backup first if you need this phone’s data.'
      )
    ) {
      return undefined;
    }
    setBusy(true);
    try {
      const result = await linkDevice({ serverUrl, pin });
      onDone(result);
    } catch (err) {
      setError(err.message || 'Could not connect');
      setBusy(false);
    }
    return undefined;
  }

  return (
    <form className="connect-server" onSubmit={connect}>
      <label className="field">
        <span className="field-l">Admin PIN (your website PIN)</span>
        <input
          className="field-input"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
          disabled={busy}
        />
      </label>

      {editUrl ? (
        <label className="field">
          <span className="field-l">Server address</span>
          <input
            className="field-input"
            value={serverUrl}
            onChange={(e) => setServerUrl(e.target.value)}
            autoCapitalize="off"
            autoCorrect="off"
            disabled={busy}
          />
        </label>
      ) : (
        <p className="loading-text connect-server-url">
          Server: {serverUrl.replace(/^https?:\/\//, '')}{' '}
          <button type="button" className="link-btn" onClick={() => setEditUrl(true)} disabled={busy}>
            change
          </button>
        </p>
      )}

      {error && <p className="pinpad-error">{error}</p>}
      <button className="submit-btn" type="submit" disabled={busy || pin.length !== 4}>
        {busy ? 'Connecting… (first time can take a minute)' : 'Connect & download data'}
      </button>
    </form>
  );
}
