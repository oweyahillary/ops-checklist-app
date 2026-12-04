/**
 * pages/Welcome.jsx — the first thing a fresh install shows.
 *
 * A short swipeable intro: what the app is, then one slide for each of the
 * three daily checklists (opening, shift, closing) and one for scores and
 * reports. Full-screen on the header's ink colour (runs under the status bar).
 *
 * Props:
 *   onStart (fn()) — "Get started" (or Skip).
 */

import { useRef, useState } from 'react';
import HotelIllustration from '../components/HotelIllustration';

const EMBER = '#e5622d';
const LIT = '#f4c76a';
const PAPER = '#f6f3ec';
const YES = '#1e8a5b';
const DIM = '#45413a';

/* Small slide icons, same palette as the hotel art. */
function SunriseIcon() {
  return (
    <svg className="welcome-icon" viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="56" fill={EMBER} opacity="0.12" />
      <path d="M30 76 a30 30 0 0 1 60 0 z" fill={LIT} />
      {[-60, -30, 0, 30, 60].map((a) => (
        <line key={a} x1="60" y1="40" x2="60" y2="30" stroke={LIT} strokeWidth="5" strokeLinecap="round" transform={`rotate(${a} 60 76)`} />
      ))}
      <rect x="18" y="76" width="84" height="6" rx="3" fill={PAPER} opacity="0.8" />
      <rect x="32" y="88" width="56" height="5" rx="2.5" fill={PAPER} opacity="0.35" />
    </svg>
  );
}

function ShiftIcon() {
  return (
    <svg className="welcome-icon" viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="56" fill={EMBER} opacity="0.12" />
      <circle cx="60" cy="60" r="34" fill="none" stroke={PAPER} strokeWidth="6" opacity="0.9" />
      {[0, 90, 180, 270].map((a) => (
        <line key={a} x1="60" y1="31" x2="60" y2="37" stroke={PAPER} strokeWidth="4" strokeLinecap="round" transform={`rotate(${a} 60 60)`} />
      ))}
      <line x1="60" y1="60" x2="60" y2="42" stroke={LIT} strokeWidth="5" strokeLinecap="round" />
      <line x1="60" y1="60" x2="74" y2="68" stroke={EMBER} strokeWidth="5" strokeLinecap="round" />
      <circle cx="60" cy="60" r="4" fill={PAPER} />
    </svg>
  );
}

function ClosingIcon() {
  return (
    <svg className="welcome-icon" viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="56" fill={EMBER} opacity="0.12" />
      <circle cx="82" cy="32" r="12" fill={PAPER} opacity="0.9" />
      <circle cx="88" cy="27" r="11" fill="#211f1b" />
      <rect x="34" y="40" width="44" height="52" rx="3" fill={DIM} />
      <rect x="40" y="46" width="32" height="46" rx="2" fill="#2c2a25" />
      <rect x="50" y="62" width="12" height="10" rx="2" fill={LIT} />
      <path d="M52 62 v-4 a4 4 0 0 1 8 0 v4" fill="none" stroke={LIT} strokeWidth="3" />
      <rect x="22" y="92" width="76" height="5" rx="2.5" fill={PAPER} opacity="0.5" />
    </svg>
  );
}

function ReportIcon() {
  return (
    <svg className="welcome-icon" viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="56" fill={EMBER} opacity="0.12" />
      <rect x="30" y="24" width="60" height="74" rx="7" fill={PAPER} />
      <rect x="40" y="66" width="9" height="20" rx="2" fill={DIM} />
      <rect x="55" y="54" width="9" height="32" rx="2" fill={EMBER} />
      <rect x="70" y="42" width="9" height="44" rx="2" fill={YES} />
      <rect x="40" y="34" width="26" height="5" rx="2.5" fill={DIM} opacity="0.5" />
    </svg>
  );
}

const SLIDES = [
  {
    art: <HotelIllustration />,
    title: (
      <>
        The hotel <span>checklist</span> app
      </>
    ),
    text: 'Daily operations checks for every outlet in your hotel, done on the phone, scored automatically.',
  },
  {
    art: <SunriseIcon />,
    kicker: '1 · Opening',
    title: 'Open on time, ready for guests',
    text: 'Before the doors open: front desk, lobby, kitchen and equipment checked and ready.',
  },
  {
    art: <ShiftIcon />,
    kicker: '2 · Shift',
    title: 'Keep standards up all day',
    text: 'Checks during service. Tap Yes or No; anything that needs fixing gets a comment and a photo.',
  },
  {
    art: <ClosingIcon />,
    kicker: '3 · Closing',
    title: 'Close up properly',
    text: 'Cleaning, cash, stock and security checked before lights out.',
  },
  {
    art: <ReportIcon />,
    kicker: 'For managers',
    title: 'See how every outlet is doing',
    text: 'Scores, flagged items with photo proof, and PDF reports to share in one tap.',
  },
];

export default function Welcome({ onStart }) {
  const [i, setI] = useState(0);
  const touch = useRef(null);
  const last = i === SLIDES.length - 1;
  const s = SLIDES[i];

  const go = (n) => setI(Math.max(0, Math.min(SLIDES.length - 1, n)));
  const onTouchStart = (e) => {
    touch.current = e.touches[0].clientX;
  };
  const onTouchEnd = (e) => {
    if (touch.current == null) return;
    const dx = e.changedTouches[0].clientX - touch.current;
    touch.current = null;
    if (dx < -50) go(i + 1);
    else if (dx > 50) go(i - 1);
  };

  return (
    <div className="welcome" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div className="welcome-inner">
        <div className="welcome-top">
          <p className="welcome-brand">OPS Checklist</p>
          {!last && (
            <button type="button" className="welcome-skip" onClick={onStart}>
              Skip
            </button>
          )}
        </div>

        <div className="welcome-slide" key={i}>
          <div className="welcome-art">{s.art}</div>
          {s.kicker && <p className="welcome-kicker">{s.kicker}</p>}
          <h1 className="welcome-tagline">{s.title}</h1>
          <p className="welcome-sub">{s.text}</p>
        </div>

        <div className="welcome-dots" role="tablist" aria-label="Intro">
          {SLIDES.map((_, n) => (
            <button
              key={n}
              type="button"
              role="tab"
              aria-selected={n === i}
              aria-label={`Slide ${n + 1}`}
              className={`welcome-dot ${n === i ? 'is-on' : ''}`}
              onClick={() => go(n)}
            />
          ))}
        </div>

        <button className="welcome-btn" onClick={last ? onStart : () => go(i + 1)}>
          {last ? 'Get started' : 'Next'}
        </button>
      </div>
    </div>
  );
}
