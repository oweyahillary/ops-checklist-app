/**
 * pages/Welcome.jsx — the first thing a fresh install shows, before setup.
 *
 * Full-screen (covers the app header, runs under the status bar) on the
 * header's ink colour, so the phone's status bar sits on dark like the rest
 * of the app.
 *
 * Props:
 *   onStart (fn()) — "Get started" → the first-run setup form.
 */

import HotelIllustration from '../components/HotelIllustration';

export default function Welcome({ onStart }) {
  return (
    <div className="welcome">
      <div className="welcome-inner">
        <HotelIllustration />

        <p className="welcome-brand">OPS Checklist</p>
        <h1 className="welcome-tagline">
          Check in.<br />Check off.<br /><span>Check out.</span>
        </h1>
        <p className="welcome-sub">
          Opening, shift and closing checks for every outlet — with photo proof, scores and reports, right
          on this phone.
        </p>

        <button className="welcome-btn" onClick={onStart}>Get started</button>
        <p className="welcome-foot">Works offline · your data stays on this device</p>
      </div>
    </div>
  );
}
