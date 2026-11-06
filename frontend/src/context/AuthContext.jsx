/**
 * context/AuthContext.jsx
 *
 * Holds the logged-in user + token for the whole app. Persists to
 * localStorage so a staff member isn't kicked out on page refresh mid-shift
 * (token still expires server-side after 12h regardless).
 *
 * Session end → login: if a stored token is already expired it's discarded on
 * load, a timer logs the user out the moment the token expires while the app is
 * open, and any authenticated request that returns 401 (via api/session.js)
 * also logs out. When `user` becomes null the app renders <Login>.
 *
 * Exports:
 *   AuthProvider — wraps the app, provides the context value below
 *   useAuth()    — hook returning { user, token, setSession, logout }
 *     user:        { id, name, role, outletId } | null
 *     token:       string | null
 *     setSession(token, user) — called after a successful login
 *     logout()                — clears state + localStorage
 */

import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { setUnauthorizedHandler } from '../api/session';

const STORAGE_KEY = 'ops_checklist_session';
const AuthContext = createContext(null);

/** Millisecond epoch when a JWT expires, or null if it can't be read. */
function tokenExpiryMs(token) {
  try {
    const b64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(b64));
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

function loadStoredSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && parsed.token) {
      const exp = tokenExpiryMs(parsed.token);
      if (exp !== null && Date.now() >= exp) {
        localStorage.removeItem(STORAGE_KEY); // already expired — start logged out
        return { token: null, user: null };
      }
      return parsed;
    }
    return { token: null, user: null };
  } catch {
    return { token: null, user: null };
  }
}

export function AuthProvider({ children }) {
  const [session, setSessionState] = useState(loadStoredSession);

  const setSession = useCallback((token, user) => {
    const next = { token, user };
    setSessionState(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }, []);

  const logout = useCallback(() => {
    setSessionState({ token: null, user: null });
    localStorage.removeItem(STORAGE_KEY);
  }, []);

  // Any authenticated request that comes back 401 bounces to login.
  useEffect(() => {
    setUnauthorizedHandler(logout);
  }, [logout]);

  // Log out the moment the token expires, even if the user is sitting idle.
  useEffect(() => {
    if (!session.token) return undefined;
    const exp = tokenExpiryMs(session.token);
    if (exp === null) return undefined;
    const ms = exp - Date.now();
    if (ms <= 0) {
      logout();
      return undefined;
    }
    const timer = setTimeout(logout, ms);
    return () => clearTimeout(timer);
  }, [session.token, logout]);

  return (
    <AuthContext.Provider
      value={{ user: session.user, token: session.token, setSession, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

/** useAuth() — access the current session anywhere in the component tree */
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
