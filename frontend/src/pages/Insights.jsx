/**
 * pages/Insights.jsx
 *
 * The analytics dashboard: headline KPIs, a per-store score trend, a store
 * league, the most-failed questions, and a store × category pass-rate heatmap.
 * Reads everything from GET /api/inspections/insights.
 */

import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchInsights } from '../api/insights';
import TrendChart from '../components/TrendChart';
import FlagsDrill from '../components/FlagsDrill';
import { scoreClass } from '../utils/ui';

const SERIES_COLORS = ['var(--ember)', 'var(--no)', 'var(--action)', 'var(--yes)'];
const RANGES = [
  { label: '7d', days: 7 },
  { label: '30d', days: 30 },
  { label: 'All', days: null },
];
const SECTION_LABEL = { opening: 'Open', shift: 'Shift', closing: 'Close' };

// heatmap thresholds are stricter than the score pill's so weak spots stand out
function heatClass(v) {
  if (v == null) return '';
  if (v >= 90) return 'good';
  if (v >= 80) return 'warn';
  return 'bad';
}

export default function Insights() {
  const { token } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(null); // null = all time
  const [drill, setDrill] = useState(null); // { title, filters } | null

  useEffect(() => {
    setLoading(true);
    fetchInsights(days, token)
      .then(setData)
      .finally(() => setLoading(false));
  }, [days, token]);

  if (loading && !data) return <p className="loading-text">Loading insights…</p>;
  if (!data) return <p className="loading-text">No data yet.</p>;

  const { kpis, trend, league, offenders, heatmap, todayStatus } = data;
  const maxFails = Math.max(1, ...offenders.map((o) => o.fails));

  function trendArrow(name) {
    const s = trend.series.find((x) => x.store === name);
    if (!s) return null;
    const vals = s.points.filter((v) => v != null);
    if (vals.length < 2) return null;
    return vals[vals.length - 1] >= vals[0] ? 'up' : 'down';
  }

  function openOffender(label) {
    setDrill({ title: label, filters: { label, days } });
  }
  function openCell(store, category, outletId) {
    setDrill({ title: `${store} · ${category}`, filters: { outletId, category, days } });
  }

  return (
    <div className="insights">
      <div className="insights-toolbar">
        {todayStatus && (
          <div className="today-strip">
            <span className="today-label">Today</span>
            {todayStatus.map((t) => (
              <span key={t.store} className="today-store">
                <span className="today-store-name">{t.store}</span>
                {t.sections.map((s) => (
                  <span
                    key={s.section}
                    className={`today-chip ${s.done ? (s.flags > 0 ? 'flagged' : 'done') : 'missing'}`}
                    title={s.done ? `${s.flags} flag${s.flags === 1 ? '' : 's'}` : 'not submitted'}
                  >
                    {SECTION_LABEL[s.section]}
                    {s.done && s.flags > 0 ? ` ${s.flags}` : ''}
                  </span>
                ))}
              </span>
            ))}
          </div>
        )}
        <div className="range-control">
          {RANGES.map((r) => (
            <button
              key={r.label}
              className={`range-btn ${days === r.days ? 'active' : ''}`}
              onClick={() => setDays(r.days)}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <div className="kpis">
        <div className="kpi"><div className="kpi-n good">{kpis.compliance}%</div><div className="kpi-l">Overall compliance</div></div>
        <div className="kpi"><div className="kpi-n bad">{kpis.flags}</div><div className="kpi-l">Flags</div></div>
        <div className="kpi"><div className="kpi-n">{kpis.inspections}</div><div className="kpi-l">Inspections</div></div>
        <div className="kpi"><div className="kpi-n">{kpis.photos}</div><div className="kpi-l">Photos</div></div>
      </div>

      <div className="insights-grid">
        <div className="card">
          <h3 className="card-h">Score trend</h3>
          <div className="chart-legend">
            {trend.series.map((s, i) => (
              <span key={s.store}>
                <span className="swatch" style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }} />
                {s.store}
              </span>
            ))}
          </div>
          {trend.dates.length > 0 ? (
            <TrendChart dates={trend.dates} series={trend.series} colors={SERIES_COLORS} />
          ) : (
            <p className="loading-text">No inspections yet.</p>
          )}
        </div>

        <div className="card">
          <h3 className="card-h">Store league</h3>
          <div className="league">
            {league.map((l) => {
              const a = trendArrow(l.name);
              return (
                <div key={l.name} className="league-row">
                  <span className="league-name">
                    {l.name}
                    {a && <span className={`trend-tag ${a}`}>{a === 'up' ? '▲' : '▼'}</span>}
                  </span>
                  <span className={`score-pill ${scoreClass(l.pct)} league-pct`}>{l.pct}%</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="insights-grid rev">
        <div className="card">
          <h3 className="card-h">Worst offenders</h3>
          <div className="bars">
            {offenders.map((o) => (
              <button key={o.label} type="button" className="bar-row bar-row--click" onClick={() => openOffender(o.label)}>
                <span className="bar-label">{o.label}</span>
                <span className="bar-count">{o.fails} fails</span>
                <span className="bar-track">
                  <span className="bar-fill" style={{ width: `${Math.round((o.fails / maxFails) * 100)}%` }} />
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="card">
          <h3 className="card-h">Category heatmap</h3>
          <div className="heat-wrap">
            <table className="heat">
              <thead>
                <tr>
                  <th />
                  {heatmap.rows.map((r) => (
                    <th key={r.store}>{r.store}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {heatmap.categories.map((cat, ci) => (
                  <tr key={cat}>
                    <td className="heat-cat">{cat}</td>
                    {heatmap.rows.map((r) => (
                      <td key={r.store} className="heat-cell-td">
                        <button
                          type="button"
                          className={`score-pill ${heatClass(r.values[ci])} heat-cell`}
                          onClick={() => openCell(r.store, cat, r.outletId)}
                          title={`See ${cat} flags at ${r.store}`}
                        >
                          {r.values[ci] == null ? '—' : `${r.values[ci]}%`}
                        </button>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {drill && (
        <FlagsDrill
          key={`${drill.title}|${JSON.stringify(drill.filters)}`}
          title={drill.title}
          filters={drill.filters}
          onClose={() => setDrill(null)}
        />
      )}
    </div>
  );
}
