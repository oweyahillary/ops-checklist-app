/**
 * components/LockScreen.jsx — Android app lock.
 *
 * Covers the app (whatever was open stays underneath, e.g. a half-filled
 * checklist) until a PIN is entered: the logged-in person's PIN unlocks;
 * another person's PIN switches to them; "Log out" goes to the PIN login.
 * Shown when the app is reopened, after a minute away, or after 5 minutes
 * without a tap (see useAppLock in App.jsx). Uses the app's own PINs, not the
 * phone's screen lock. Wrong PINs are throttled by the login route.
 * If fingerprint unlock is on for this phone (More), the fingerprint prompt
 * opens straight away; the PIN pad stays as the fallback.
 *
 * Props: user, onUnlock(token, user), onSwitch(token, user), onLogout()
 */

import { useCallback, useEffect, useState } from 'react';
import { login } from '../api/auth';
import { useAuth } from '../context/AuthContext';
import { biometricAvailable, biometricEnabled, verifyBiometric } from '../utils/biometric';
import { FingerprintIcon } from './Icons';
import PinPad from './PinPad';
import AppLogo from './AppLogo';
import { pinErrorText } from '../pages/Login';

export default function LockScreen({ user, onUnlock, onSwitch, onLogout }) {
  const [error, setError] = useState(null);
  const [checking, setChecking] = useState(false);
  const [canFinger, setCanFinger] = useState(false);
  const { token } = useAuth();

  const tryFinger = useCallback(async () => {
    if (await verifyBiometric(`${user.name}, touch the sensor to continue`)) onUnlock(token, user);
  }, [user, token, onUnlock]);

  useEffect(() => {
    if (!biometricEnabled()) return;
    biometricAvailable().then((ok) => {
      setCanFinger(ok);
      if (ok) tryFinger();
    });
    // once, when the lock appears
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
        {canFinger && (
          <button type="button" className="tonal-btn lock-finger" onClick={tryFinger}>
            <FingerprintIcon size={20} />
            <span>Use fingerprint</span>
          </button>
        )}
        <button type="button" className="link-btn setup-switch" onClick={onLogout}>
          Not {user.name}? Log out
        </button>
      </div>
    </div>
  );
}
