/**
 * pages/Login.jsx
 *
 * PIN-only login — the PIN alone identifies the user (no outlet/username
 * step). On success, stores the session via AuthContext and calls onLoggedIn().
 *
 * Android app (local mode):
 *   First launch — the welcome slides show at once, and behind them the phone
 *   opens its database and links itself to the hotel's server (no PIN —
 *   local/sync.js autoLink), downloading stores, staff and checklists (the
 *   history follows in the background after login). If the slides are
 *   skipped before that's done, a short "Getting your hotel ready" screen.
 *   If the server can't be reached: try again, or set up a hotel on this
 *   phone (FirstRunSetup — standalone, can be connected later from More).
 *   Later launches — straight to the PIN pad (the database finishes opening
 *   while the PIN is typed).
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
import AppLogo from '../components/AppLogo';
import FirstRunSetup from './FirstRunSetup';
import Welcome from './Welcome';

const WELCOME_SEEN = 'ops_welcome_seen';
const DEVICE_READY = 'ops_device_ready'; // this phone has its stores + staff

function flag(key) {
  try {
    return !!localStorage.getItem(key);
  } catch {
    return false;
  }
}
function setFlag(key) {
  try {
    localStorage.setItem(key, '1');
  } catch {
    /* ignore */
  }
}

// Getting the phone ready — started once, as early as possible, and shared
// by every render (it carries on while the welcome slides are shown).
let prep = null;
let phase = 'opening'; // opening | linking
let onPhase = null;
function setPhase(p) {
  phase = p;
  if (onPhase) onPhase(p);
}
/** -> Promise<'ready' | 'nolink'>; rejects with err.db for a database failure. */
function prepare(retry = false) {
  if (!prep || retry) {
    prep = (async () => {
      setPhase('opening');
      let status;
      try {
        status = await fetchSetupStatus(); // opens the database (slowest on a fresh install)
      } catch (e) {
        const err = new Error(e.message);
        err.db = true;
        throw err;
      }
      if (!status.needsSetup) return 'ready';
      if (!SYNC_ENROLL_KEY) return 'nolink';
      setPhase('linking');
      await autoLink();
      return 'ready';
    })();
    prep.catch(() => {});
  }
  return prep;
}

/** The message under the PIN pad for a failed login. */
export function pinErrorText(err) {
  if (err.status === 401) return 'Wrong PIN — try again';
  if (err.status === 429) return (err.data && err.data.error) || 'Too many wrong PINs — wait a moment';
  return 'Login failed — try again';
}

function Splash() {
  return (
    <div className="login-screen login-screen--splash">
      <AppLogo size={88} />
      <p className="splash-name">OPS Checklist</p>
    </div>
  );
}

export default function Login({ onLoggedIn }) {
  const { setSession } = useAuth();
  const [pinError, setPinError] = useState(null);
  const [checking, setChecking] = useState(false);
  const [welcomeDone, setWelcomeDone] = useState(!IS_LOCAL || flag(WELCOME_SEEN));
  // null = still getting ready | ready | nolink | noserver | error
  const [outcome, setOutcome] = useState(IS_LOCAL ? null : 'ready');
  const [phaseNow, setPhaseNow] = useState(phase);
  const [standalone, setStandalone] = useState(false);
  const [connectError, setConnectError] = useState(null);

  const follow = useCallback((p) => {
    setOutcome(null);
    setConnectError(null);
    p.then(
      (r) => {
        if (r === 'ready') setFlag(DEVICE_READY);
        setOutcome(r);
      },
      (e) => {
        setConnectError(e.message || 'Couldn’t reach the server');
        setOutcome(e.db ? 'error' : 'noserver');
      }
    );
  }, []);

  useEffect(() => {
    if (!IS_LOCAL) return undefined;
    onPhase = setPhaseNow;
    setPhaseNow(phase);
    follow(prepare());
    return () => {
      onPhase = null;
    };
  }, [follow]);

  async function handlePinSubmit(pin) {
    setPinError(null);
    setChecking(true);
    try {
      const { token, user } = await login(pin);
      setSession(token, user);
      if (onLoggedIn) onLoggedIn();
    } catch (err) {
      setPinError(pinErrorText(err));
    } finally {
      setChecking(false);
    }
  }

  if (!welcomeDone) {
    return (
      <Welcome
        onStart={() => {
          setFlag(WELCOME_SEEN);
          setWelcomeDone(true);
        }}
      />
    );
  }
  if (standalone) {
    return (
      <FirstRunSetup
        onBack={() => setStandalone(false)}
        onDone={(token, user) => {
          setFlag(DEVICE_READY);
          setSession(token, user);
          if (onLoggedIn) onLoggedIn();
        }}
      />
    );
  }
  if (outcome === 'error') {
    return (
      <div className="login-screen">
        <AppLogo size={72} />
        <p className="pinpad-error">Couldn’t open the on-device database. Close and reopen the app.</p>
      </div>
    );
  }
  if (outcome === 'noserver' || outcome === 'nolink') {
    const canLink = outcome === 'noserver';
    return (
      <div className="login-screen setup-screen">
        <h1 className="app-title">{canLink ? 'Can’t reach the server' : 'Welcome'}</h1>
        <p className="login-hint">
          {canLink
            ? 'Check that the phone has internet, then try again. Or set up a hotel on this phone to start right away.'
            : 'Set up a hotel on this phone to get started.'}
        </p>
        {connectError && canLink && !/connection|too long/i.test(connectError) && (
          <p className="loading-text">({connectError})</p>
        )}
        {canLink && (
          <button className="submit-btn" onClick={() => follow(prepare(true))}>
            Try again
          </button>
        )}
        <button
          type="button"
          className={canLink ? 'link-btn setup-switch' : 'submit-btn'}
          onClick={() => setStandalone(true)}
        >
          Set up a hotel on this phone
        </button>
      </div>
    );
  }
  // Still getting ready: a phone that's been set up before goes straight to
  // the PIN pad; a new one shows what it's doing.
  if (outcome === null && !flag(DEVICE_READY)) {
    if (phaseNow !== 'linking') return <Splash />;
    return (
      <div className="login-screen setup-screen">
        <div className="connect-spinner" aria-hidden="true" />
        <h1 className="app-title">Getting your hotel ready</h1>
        <p className="login-hint">Downloading stores, staff and checklists…</p>
      </div>
    );
  }

  return (
    <div className="login-screen login-screen--pin">
      {IS_LOCAL && <AppLogo size={64} />}
      <h1 className="app-title">OPS Checklist</h1>
      <p className="login-hint">{checking ? 'Checking…' : 'Enter your PIN'}</p>
      <PinPad onSubmit={handlePinSubmit} error={pinError} busy={checking} />
    </div>
  );
}
