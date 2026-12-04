/**
 * components/HotelIllustration.jsx — the welcome screen's vector art.
 *
 * A hotel at dusk (lit windows, an ember awning over the door), with the two
 * tools of the trade in front: a clipboard of ticked checks and a front-desk
 * service bell. Pure inline SVG in the app's palette, so it's crisp at any
 * size, works offline and adds no image files. A few windows "twinkle" and the
 * ticks draw in (CSS in styles.css, off under prefers-reduced-motion).
 */

const INK = '#1b1a17';
const WALL = '#2c2a25';
const WALL_EDGE = '#3a3731';
const LIT = '#f4c76a';
const DIM = '#45413a';
const EMBER = '#e5622d';
const PAPER = '#f6f3ec';
const YES = '#1e8a5b';
const STEEL = '#9a9488'; // bell base/knob — must read against the dark backdrop

// 4 columns × 5 floors; true = lit. Hand-picked so it looks lived-in.
const WINDOWS = [
  [true, false, true, true],
  [false, true, true, false],
  [true, true, false, true],
  [false, true, true, true],
  [true, false, true, false],
];
const TWINKLE = new Set(['0-1', '2-2', '3-0', '4-3']);

export default function HotelIllustration() {
  return (
    <svg className="hotel-art" viewBox="0 0 320 250" role="img" aria-label="A hotel at dusk with a checklist and a service bell">
      {/* sky glow + stars + moon */}
      <circle cx="160" cy="130" r="118" fill={EMBER} opacity="0.10" />
      <circle cx="160" cy="130" r="84" fill={EMBER} opacity="0.08" />
      <circle cx="262" cy="34" r="11" fill={PAPER} opacity="0.9" />
      <circle cx="267" cy="30" r="10" fill={INK} />
      {[
        [40, 30], [70, 58], [252, 76], [286, 112], [30, 96], [118, 18], [214, 22],
      ].map(([x, y], i) => (
        <circle key={i} className="hotel-star" cx={x} cy={y} r="1.6" fill={PAPER} opacity="0.7" style={{ animationDelay: `${i * 0.4}s` }} />
      ))}

      {/* side wings */}
      <rect x="58" y="112" width="40" height="104" rx="3" fill={WALL_EDGE} />
      <rect x="222" y="112" width="40" height="104" rx="3" fill={WALL_EDGE} />
      {[0, 1, 2].map((r) => (
        <g key={r}>
          <rect x="68" y={124 + r * 28} width="20" height="14" rx="2" fill={r === 1 ? LIT : DIM} />
          <rect x="232" y={124 + r * 28} width="20" height="14" rx="2" fill={r === 0 ? LIT : DIM} />
        </g>
      ))}

      {/* main tower */}
      <rect x="96" y="44" width="128" height="172" rx="4" fill={WALL} />
      <rect x="92" y="40" width="136" height="10" rx="3" fill={WALL_EDGE} />
      {/* rooftop sign */}
      <rect x="124" y="20" width="72" height="22" rx="4" fill={INK} stroke={EMBER} strokeWidth="2" />
      <text x="160" y="35.5" textAnchor="middle" fontFamily="ui-monospace, Menlo, Consolas, monospace" fontSize="12" fontWeight="700" letterSpacing="3" fill={EMBER}>
        HOTEL
      </text>
      <line x1="136" y1="42" x2="136" y2="44" stroke={EMBER} strokeWidth="2" />
      <line x1="184" y1="42" x2="184" y2="44" stroke={EMBER} strokeWidth="2" />

      {/* windows */}
      {WINDOWS.map((row, r) =>
        row.map((lit, c) => (
          <rect
            key={`${r}-${c}`}
            className={TWINKLE.has(`${r}-${c}`) ? 'hotel-window hotel-window--twinkle' : 'hotel-window'}
            style={{ animationDelay: `${(r + c) * 0.7}s` }}
            x={110 + c * 27}
            y={60 + r * 24}
            width="19"
            height="15"
            rx="2"
            fill={lit ? LIT : DIM}
          />
        ))
      )}

      {/* entrance: awning + doors */}
      <path d="M128 184 h64 l8 12 h-80 z" fill={EMBER} />
      {[0, 1, 2, 3, 4].map((i) => (
        <rect key={i} x={124 + i * 16} y="196" width="8" height="4" fill={PAPER} opacity="0.85" />
      ))}
      <rect x="140" y="200" width="40" height="16" fill={INK} />
      <rect x="143" y="202" width="16" height="14" fill={LIT} opacity="0.55" />
      <rect x="161" y="202" width="16" height="14" fill={LIT} opacity="0.55" />

      {/* ground */}
      <rect x="20" y="214" width="280" height="4" rx="2" fill={WALL_EDGE} />
      {/* shrubs */}
      <circle cx="44" cy="206" r="10" fill={YES} opacity="0.85" />
      <circle cx="56" cy="209" r="7" fill={YES} opacity="0.7" />
      <circle cx="276" cy="206" r="10" fill={YES} opacity="0.85" />
      <circle cx="264" cy="209" r="7" fill={YES} opacity="0.7" />

      {/* clipboard (front left) */}
      <g transform="translate(18 150) rotate(-8)">
        <rect x="0" y="6" width="58" height="76" rx="6" fill={PAPER} stroke={INK} strokeWidth="2" />
        <rect x="18" y="0" width="22" height="12" rx="3" fill={EMBER} />
        {[0, 1, 2].map((i) => (
          <g key={i}>
            <path className="hotel-tick" style={{ animationDelay: `${0.4 + i * 0.35}s` }} d={`M9 ${30 + i * 17} l4 4 l8 -9`} fill="none" stroke={YES} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="26" y={28 + i * 17} width="24" height="4" rx="2" fill={INK} opacity="0.25" />
          </g>
        ))}
      </g>

      {/* service bell (front right) */}
      <g transform="translate(240 178)">
        <rect x="-4" y="30" width="64" height="9" rx="4.5" fill={STEEL} />
        <path d="M2 30 a26 26 0 0 1 52 0 z" fill={LIT} stroke={STEEL} strokeWidth="2" />
        <path d="M13 21 a17 15 0 0 1 11 -9" fill="none" stroke={PAPER} strokeWidth="3" strokeLinecap="round" opacity="0.85" />
        <rect x="25" y="0" width="6" height="5" rx="1.5" fill={STEEL} />
        <circle cx="28" cy="-2" r="5" fill={STEEL} />
      </g>
    </svg>
  );
}
