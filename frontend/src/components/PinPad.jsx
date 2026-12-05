/**
 * components/PinPad.jsx
 *
 * Props:
 *   length (number, default 4) — expected PIN length
 *   onSubmit (fn(pin: string)) — called once `length` digits are entered
 *   onBack (fn()) — return to staff selection
 *   error (string, optional) — shown above the pad, e.g. "Wrong PIN"
 *   busy (bool) — the PIN is being checked: dots pulse, keys ignored
 * Purpose: Login step 3. Numeric keypad rather than a text input — faster
 *          to tap on a phone/tablet than opening a keyboard, and avoids
 *          autocomplete/autofill surprises for a PIN field.
 */

import { useState } from 'react';

export default function PinPad({ length = 4, onSubmit, onBack, error, busy = false }) {
  const [pin, setPin] = useState('');

  function pressDigit(d) {
    if (busy || pin.length >= length) return;
    const next = pin + d;
    setPin(next);
    if (next.length === length) {
      onSubmit(next);
      setPin('');
    }
  }

  function pressBackspace() {
    setPin((p) => p.slice(0, -1));
  }

  return (
    <div className="pinpad">
      {onBack && (
        <button className="link-back" onClick={onBack}>&larr; Back</button>
      )}

      {error && <p className="pinpad-error">{error}</p>}

      <div className={`pinpad-dots ${busy ? 'is-busy' : ''}`}>
        {Array.from({ length }).map((_, i) => (
          <span key={i} className={`pinpad-dot ${busy || i < pin.length ? 'filled' : ''}`} />
        ))}
      </div>

      <div className="pinpad-grid">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} className="pinpad-key" onClick={() => pressDigit(d)}>
            {d}
          </button>
        ))}
        <span />
        <button className="pinpad-key" onClick={() => pressDigit('0')}>0</button>
        <button className="pinpad-key pinpad-key--action" onClick={pressBackspace}>
          &#9003;
        </button>
      </div>
    </div>
  );
}
