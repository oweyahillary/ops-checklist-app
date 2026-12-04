/**
 * pages/Login.jsx
 *
 * PIN-only login — the PIN alone identifies the user (no outlet/username
 * step). On success, stores the session via AuthContext and calls onLoggedIn().
 *
 * Props:
 *   onLoggedIn (fn()) — optional; called after a successful login.
 */

import { useEffect, useState } from 'react';
import { login } from '../api/auth';
import { fetchSetupStatus } from '../api/device';
import { useAuth } from '../context/AuthContext';
import { IS_LOCAL } from '../config';
import PinPad from '../components/PinPad';
import FirstRunSetup from './FirstRunSetup';
import Welcome from './Welcome';

export default function Login({ onLoggedIn }) {
  const { setSession } = useAuth();
  const [pinError, setPinError] = useState(null);
  // Local mode: a fresh install has no users yet → first-run setup instead.
  const [setup, setSetup] = useState(IS_LOCAL ? 'checking' : 'done');

  useEffect(() => {
    if (!IS_LOCAL) return;
    fetchSetupStatus()
      .then((s) => setSetup(s.needsSetup ? 'needed' : 'done'))
      .catch(() => setSetup('error'));
  }, []);

  if (setup === 'checking') return <p className="loading-text">Starting…</p>;
  if (setup === 'error') return <p className="pinpad-error">Couldn’t open the on-device database. Close and reopen the app.</p>;
  if (setup === 'needed') return <Welcome onStart={() => setSetup('form')} />;
  if (setup === 'form') {
    return (
      <FirstRunSetup
        onDone={(token, user) => {
          setSession(token, user);
          if (onLoggedIn) onLoggedIn();
        }}
      />
    );
  }

  async function handlePinSubmit(pin) {
    setPinError(null);
    try {
      const { token, user } = await login(pin);
      setSession(token, user);
      if (onLoggedIn) onLoggedIn();
    } catch (err) {
      setPinError(err.status === 401 ? 'Wrong PIN — try again' : 'Login failed — try again');
    }
  }

  return (
    <div className="login-screen">
      <h1 className="app-title">OPS Checklist</h1>
      <p className="login-hint">Enter your PIN</p>
      <PinPad onSubmit={handlePinSubmit} error={pinError} />
    </div>
  );
}
