/**
 * pages/FirstRunSetup.jsx — shown once, on a fresh install (local mode).
 *
 * Only used when the phone couldn't link to the hotel's server (no server,
 * or no connection on first launch — see Login.jsx). The first person
 * creates the admin login (name + 4-digit PIN) and the first outlet; data then
 * lives on this phone only. An admin can still connect it to a server later
 * from the Sync tab.
 *
 * Props:
 *   onDone (fn(token, user)) — called with the new admin's session.
 *   onBack (fn())            — optional: back to the connection screen.
 */

import { useState } from 'react';
import { runSetup } from '../api/device';

export default function FirstRunSetup({ onDone, onBack }) {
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

  return (
    <form className="login-screen setup-screen" onSubmit={save}>
      <h1 className="app-title">Set up your hotel</h1>
      <p className="login-hint">You’ll be the admin on this phone. You can add staff and more outlets afterwards.</p>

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
        <span className="field-l">First outlet name</span>
        <input className="field-input" value={storeName} onChange={(e) => setStoreName(e.target.value)} />
      </label>

      {error && <p className="pinpad-error">{error}</p>}
      <button className="submit-btn" type="submit" disabled={saving || !name.trim() || !storeName.trim()}>
        {saving ? 'Setting up…' : 'Create admin & start'}
      </button>
      {onBack && (
        <button type="button" className="link-btn setup-switch" onClick={onBack} disabled={saving}>
          Back
        </button>
      )}
    </form>
  );
}
