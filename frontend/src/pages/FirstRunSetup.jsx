/**
 * pages/FirstRunSetup.jsx — shown once, on a fresh install (local mode).
 *
 * Two ways in:
 *   connect    — (default) an admin links the phone to the company server with
 *                their PIN; all stores, staff and history download and keep
 *                syncing. Staff then log in with their usual PINs.
 *   standalone — no server: the first person creates the admin login (name +
 *                4-digit PIN) and the first store; data stays on this phone.
 *
 * Props:
 *   onDone (fn(token, user)) — called with the new admin's session.
 */

import { useState } from 'react';
import { runSetup } from '../api/device';
import ConnectServer from '../components/ConnectServer';

export default function FirstRunSetup({ onDone }) {
  const [mode, setMode] = useState('connect');
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [storeName, setStoreName] = useState('');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  async function save(e) {
    e.preventDefault();
    setError(null);
    if (!/^\d{4}$/.test(pin)) return setError('PIN must be exactly 4 digits');
    if (pin !== pin2) return setError('The two PINs don’t match');
    setSaving(true);
    try {
      const { token, user } = await runSetup({ name, pin, storeName });
      onDone(token, user);
    } catch (err) {
      setError(err.message || 'Setup failed');
      setSaving(false);
    }
  }

  const digits = (v) => v.replace(/\D/g, '').slice(0, 4);

  if (mode === 'connect') {
    return (
      <div className="login-screen setup-screen">
        <h1 className="app-title">Connect this phone</h1>
        <p className="login-hint">
          Link to your company server to bring in your stores, staff and checklists. The phone keeps working offline
          and syncs whenever it has signal.
        </p>
        <ConnectServer onDone={() => window.location.reload()} />
        <button type="button" className="link-btn setup-switch" onClick={() => setMode('standalone')}>
          No server? Set up this phone on its own
        </button>
      </div>
    );
  }

  return (
    <form className="login-screen setup-screen" onSubmit={save}>
      <h1 className="app-title">Welcome</h1>
      <p className="login-hint">Set up this device. You’ll be the admin — you can add staff and more stores afterwards.</p>

      <label className="field">
        <span className="field-l">Your name</span>
        <input className="field-input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <label className="field">
        <span className="field-l">Choose a 4-digit PIN</span>
        <input
          className="field-input"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          value={pin}
          onChange={(e) => setPin(digits(e.target.value))}
        />
      </label>
      <label className="field">
        <span className="field-l">Confirm PIN</span>
        <input
          className="field-input"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          value={pin2}
          onChange={(e) => setPin2(digits(e.target.value))}
        />
      </label>
      <label className="field">
        <span className="field-l">First store name</span>
        <input className="field-input" value={storeName} onChange={(e) => setStoreName(e.target.value)} />
      </label>

      {error && <p className="pinpad-error">{error}</p>}
      <button className="submit-btn" type="submit" disabled={saving || !name.trim() || !storeName.trim()}>
        {saving ? 'Setting up…' : 'Create admin & start'}
      </button>
      <button type="button" className="link-btn setup-switch" onClick={() => setMode('connect')} disabled={saving}>
        Connect to a server instead
      </button>
    </form>
  );
}
