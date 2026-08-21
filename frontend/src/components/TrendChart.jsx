/**
 * components/TrendChart.jsx
 *
 * Props:
 *   dates  (['YYYY-MM-DD', …])
 *   series ([{ store, points: [number|null, …] }]) — aligned to dates
 *   colors ([cssColor, …]) — one per series
 * A small hand-rolled SVG multi-line chart of score % over time, with a muted
 * grid, sparse date labels, and an emphasized end point + value per line.
 */

export default function TrendChart({ dates, series, colors }) {
  const w = 640;
  const h = 230;
  const padL = 28;
  const padR = 16;
  const padT = 12;
  const padB = 26;
  const pw = w - padL - padR;
  const ph = h - padT - padB;
  const lo = 65;
  const hi = 100;

  const X = (i) => (dates.length <= 1 ? padL : padL + (i / (dates.length - 1)) * pw);
  const Y = (v) => padT + ((hi - v) / (hi - lo)) * ph;
  const grid = [70, 80, 90, 100];

  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" className="trend-chart" role="img" aria-label="Score trend over time">
      {grid.map((g) => (
        <g key={g}>
          <line x1={padL} y1={Y(g)} x2={w - padR} y2={Y(g)} stroke="var(--line)" strokeWidth="1" />
          <text x="2" y={Y(g) + 3} className="trend-axis">{g}</text>
        </g>
      ))}

      {dates.map((d, i) =>
        i % 2 === 0 ? (
          <text key={d} x={X(i)} y={h - 8} className="trend-axis" textAnchor="middle">
            {d.slice(5)}
          </text>
        ) : null
      )}

      {series.map((s, si) => {
        const color = colors[si % colors.length];
        const pts = s.points
          .map((v, i) => (v == null ? null : `${X(i)},${Y(v)}`))
          .filter(Boolean)
          .join(' ');
        let lastIdx = -1;
        s.points.forEach((v, i) => {
          if (v != null) lastIdx = i;
        });
        const lastV = lastIdx >= 0 ? s.points[lastIdx] : null;
        return (
          <g key={s.store}>
            <polyline
              points={pts}
              fill="none"
              stroke={color}
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {lastIdx >= 0 && <circle cx={X(lastIdx)} cy={Y(lastV)} r="4" fill={color} />}
            {lastIdx >= 0 && (
              <text x={X(lastIdx) - 6} y={Y(lastV) - 8} fill={color} textAnchor="end" className="trend-endlabel">
                {lastV}%
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
