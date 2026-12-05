/**
 * components/LockScreen.jsx — Android app lock.
 *
 * Covers the app (whatever was open stays underneath, e.g. a half-filled
 * checklist) until a PIN is entered: the logged-in person's PIN unlocks;
 * another person's PIN switches to them; "Log out" goes to the PIN login.
 * Shown when the app is reopened, after a minute away, or after 5 minutes
 * without a tap (see useAppLock in App.jsx). Uses the app's own PINs, not the
 * phone's screen lock. Wrong PINs are throttled by the login route.
 *
 * Props: user, onUnlock(token, user), onSwitch(token, user), onLogout()
 */

import { useState } from 'react';
import { login } from '../api/auth';
import PinPad from './PinPad';
import AppLogo from './AppLogo';
import { pinErrorText } from '../pages/Login';

export default function LockScreen({ user, onUnlock, onSwitch, onLogout }) {
  const [error, setError] = useState(null);
  const [checking, setChecking] = useState(false);

  async function submit(pin) {
    setError(null);
    setChecking(true);
    try {
      const res = await login(pin);
      if (res.user.id === user.id) onUnlock(res.token, res.user);
      else onSwitch(res.token, res.user);
    } catch (err) {
      setError(pinErrorText(err));
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="app-shell--login lock-screen" role="dialog" aria-label="App locked">
      <div className="login-screen login-screen--pin">
        <AppLogo size={56} />
        <h1 className="app-title">Locked</h1>
        <p className="login-hint">{checking ? 'Checking…' : `${user.name}, enter your PIN`}</p>
        <PinPad onSubmit={submit} error={error} busy={checking} />
        <button type="button" className="link-btn setup-switch" onClick={onLogout}>
          Not {user.name}? Log out
        </button>
      </div>
    </div>
  );
}
