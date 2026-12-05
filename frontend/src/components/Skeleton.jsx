/**
 * components/Skeleton.jsx — grey placeholder blocks shown while a screen's
 * data loads, shaped like what's coming (instead of a "Loading…" line).
 *
 * Props: variant — 'insights' (KPI tiles + chart + list) or 'list' (cards).
 */

export default function Skeleton({ variant = 'list', rows = 4 }) {
  if (variant === 'insights') {
    return (
      <div className="skeleton" aria-busy="true" aria-label="Loading">
        <div className="skel skel--chips" />
        <div className="skel-grid">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skel skel--tile" />
          ))}
        </div>
        <div className="skel skel--chart" />
        <div className="skel skel--row" />
        <div className="skel skel--row" />
      </div>
    );
  }
  return (
    <div className="skeleton" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skel skel--card" />
      ))}
    </div>
  );
}
