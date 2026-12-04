/**
 * pages/Login.jsx
 *
 * PIN-only login — the PIN alone identifies the user (no outlet/username
 * step). On success, stores the session via AuthContext and calls onLoggedIn().
 *
 * Android app (local mode), when the phone has no data yet:
 *   welcome slides (first launch only)
 *   → connecting: links itself to the hotel's server (no PIN — local/sync.js
 *     autoLink) and downloads outlets, staff and checklists
 *   → PIN login, with the staff's usual PINs.
 *   If the server can't be reached: try again, or set up a hotel on this phone
 *   (FirstRunSetup — standalone, can be connected later from the Sync tab).
 * Once there's data, it's straight to the PIN pad — online or not.
 *
 * Props:
 *   onLoggedIn (fn()) — optional; called after a successful login.
 */

import { useCallback, useEffect, useState } from 'react';
import { login } from '../api/auth';
import { fetchSetupStatus, autoLink } from '../api/device';
import { useAuth } from '../context/AuthContext';
import { IS_LOCAL, SYNC_ENROLL_KEY } from '../config';
import PinPad from '../components/PinPad';
import FirstRunSetup from './FirstRunSetup';
import Welcome from './Welcome';

const WELCOME_SEEN = 'ops_welcome_seen';

export default function Login({ onLoggedIn }) {
  const { setSession } = useAuth();
  const [pinError, setPinError] = useState(null);
  // checking | welcome | connecting | noserver | setup | done | error
  const [setup, setSetup] = useState(IS_LOCAL ? 'checking' : 'done');
  const [connectError, setConnectError] = useState(null);

  const connect = useCallback(async () => {
    if (!SYNC_ENROLL_KEY) return setSetup('noserver');
    setSetup('connecting');
    setConnectError(null);
    try {
      await autoLink();
      setSetup('done');
    } catch (err) {
      setConnectError(err.message || 'Couldn’t reach the server');
      setSetup('noserver');
    }
    return undefined;
  }, []);

  useEffect(() => {
    if (!IS_LOCAL) return;
    fetchSetupStatus()
      .then((s) => {
        if (!s.needsSetup) return setSetup('done');
        let seen = false;
        try {
          seen = !!localStorage.getItem(WELCOME_SEEN);
        } catch {
          /* ignore */
        }
        return seen ? connect() : setSetup('welcome');
      })
      .catch(() => setSetup('error'));
  }, [connect]);

  if (setup === 'checking') return <p className="loading-text">Starting…</p>;
  if (setup === 'error') return <p className="pinpad-error">Couldn’t open the on-device database. Close and reopen the app.</p>;
  if (setup === 'welcome') {
    return (
      <Welcome
        onStart={() => {
          try {
            localStorage.setItem(WELCOME_SEEN, '1');
          } catch {
            /* ignore */
          }
          connect();
        }}
      />
    );
  }
  if (setup === 'connecting') {
    return (
      <div className="login-screen setup-screen">
        <div className="connect-spinner" aria-hidden="true" />
        <h1 className="app-title">Getting your hotel ready</h1>
        <p className="login-hint">
          Downloading outlets, staff and checklists. The first time can take up to a minute.
        </p>
      </div>
    );
  }
  if (setup === 'noserver') {
    return (
      <div className="login-screen setup-screen">
        <h1 className="app-title">Can’t reach the server</h1>
        <p className="login-hint">
          {SYNC_ENROLL_KEY
            ? 'Check that the phone has internet, then try again. Or set up a hotel on this phone to start right away.'
            : 'Set up a hotel on this phone to get started.'}
        </p>
        {connectError && SYNC_ENROLL_KEY && !/connection|too long/i.test(connectError) && (
          <p className="loading-text">({connectError})</p>
        )}
        {SYNC_ENROLL_KEY && (
          <button className="submit-btn" onClick={connect}>
            Try again
          </button>
        )}
        <button
          type="button"
          className={SYNC_ENROLL_KEY ? 'link-btn setup-switch' : 'submit-btn'}
          onClick={() => setSetup('setup')}
        >
          Set up a hotel on this phone
        </button>
      </div>
    );
  }
  if (setup === 'setup') {
    return (
      <FirstRunSetup
        onBack={() => setSetup('noserver')}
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
