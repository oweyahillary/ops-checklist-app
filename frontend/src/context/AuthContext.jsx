/**
 * context/AuthContext.jsx
 *
 * Holds the logged-in user + token for the whole app. Persists to
 * localStorage so a staff member isn't kicked out on page refresh mid-shift
 * (token still expires server-side after 12h regardless).
 *
 * Exports:
 *   AuthProvider — wraps the app, provides the context value below
 *   useAuth()    — hook returning { user, token, setSession, logout }
 *     user:        { id, name, role, outletId } | null
 *     token:       string | null
 *     setSession(token, user) — called after a successful login
 *     logout()                — clears state + localStorage
 */

import { createContext, useContext, useState, useCallback } from 'react';

const STORAGE_KEY = 'ops_checklist_session';
const AuthContext = createContext(null);

function loadStoredSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : { token: null, user: null };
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
