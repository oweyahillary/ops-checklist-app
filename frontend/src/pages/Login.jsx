/**
 * pages/Login.jsx
 *
 * PIN-only login — the PIN alone identifies the user (no outlet/username
 * step). On success, stores the session via AuthContext and calls onLoggedIn().
 *
 * Props:
 *   onLoggedIn (fn()) — optional; called after a successful login.
 */

import { useState } from 'react';
import { login } from '../api/auth';
import { useAuth } from '../context/AuthContext';
import PinPad from '../components/PinPad';

export default function Login({ onLoggedIn }) {
  const { setSession } = useAuth();
  const [pinError, setPinError] = useState(null);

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
