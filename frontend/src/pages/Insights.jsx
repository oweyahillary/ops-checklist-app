/**
 * pages/Insights.jsx
 *
 * The analytics dashboard: headline numbers (compliance, checklists done vs
 * expected, missed, failed items), how each checklist — opening, shift,
 * closing — is going (pass rate, done, most-failed question), a store ×
 * checklist scorecard, the score trend, store league, most-failed questions
 * and a store × category heatmap.
 * Reads everything from GET /api/inspections/insights, filtered by a date
 * range (today / 7 days / 30 days / all) and optionally one store.
 */

import Skeleton from '../components/Skeleton';
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchInsights } from '../api/insights';
import { fetchOutlets } from '../api/auth';
import TrendChart from '../components/TrendChart';
import FlagsDrill from '../components/FlagsDrill';
import { scoreClass } from '../utils/ui';

const SECTION_NAMES = { opening: 'Opening', shift: 'Shift', closing: 'Closing' };
const SECTION_SHORT = { opening: 'Open', shift: 'Shift', closing: 'Close' };

/** "5 of 7 done" / "5 done" (no expected count for all-time). */
function doneText(done, expected) {
  return expected ? `${done} of ${expected} done` : `${done} done`;
}

const SERIES_COLORS = ['var(--ember)', 'var(--no)', 'var(--action)', 'var(--yes)'];
// days = how many days back, today included.
const RANGES = [
  { label: 'Today', days: 1 },
  { label: '7 days', days: 7 },
  { label: '30 days', days: 30 },
  { label: 'All', days: null },
];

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
  const [days, setDays] = useState(7); // null = all time
  const [outletId, setOutletId] = useState(null); // null = every store
  const [stores, setStores] = useState([]);
  const [drill, setDrill] = useState(null); // { title, filters } | null

  useEffect(() => {
    fetchOutlets().then(setStores).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    fetchInsights({ days, outletId }, token)
      .then(setData)
      .finally(() => setLoading(false));
  }, [days, outletId, token]);

  if (loading && !data) return <Skeleton variant="insights" />;
  if (!data) return <p className="loading-text">No data yet.</p>;

  const { kpis, trend, league, offenders, heatmap, sections = [], scorecard = [] } = data;
  // More than a handful of lines is unreadable: show one "all stores" line
  // (average of the stores' daily scores) and let the store filter do the rest.
  const MAX_LINES = 5;
  const combined = trend.series.length > MAX_LINES;
  const chartSeries = combined
    ? [
        {
          store: 'All stores',
          points: trend.dates.map((_, i) => {
            const v = trend.series.map((x) => x.points[i]).filter((n) => n != null);
            return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
          }),
        },
      ]
    : trend.series;
  const missed = kpis.expected != null ? Math.max(0, kpis.expected - kpis.inspections) : null;
  const maxFails = Math.max(1, ...offenders.map((o) => o.fails));

  function trendArrow(name) {
    const s = trend.series.find((x) => x.store === name);
    if (!s) return null;
    const vals = s.points.filter((v) => v != null);
    if (vals.length < 2) return null;
    return vals[vals.length - 1] >= vals[0] ? 'up' : 'down';
  }

  function openOffender(label) {
    setDrill({ title: label, filters: { label, days, outletId } });
  }
  function openCell(store, category, outletId) {
    setDrill({ title: `${store} · ${category}`, filters: { outletId, category, days } });
  }

  return (
    <div className={`insights ${loading ? 'is-refreshing' : ''}`}>
      <div className="insights-toolbar">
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
        {stores.length > 1 && (
          <select
            className="store-filter"
            value={outletId || ''}
            onChange={(e) => setOutletId(e.target.value ? Number(e.target.value) : null)}
            aria-label="Store"
          >
            <option value="">All stores</option>
            {stores.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="kpis">
        <div className="kpi">
          <div className={`kpi-n ${kpis.inspections ? scoreClass(kpis.compliance) : ''}`}>
            {kpis.inspections ? `${kpis.compliance}%` : '—'}
          </div>
          <div className="kpi-l">Compliance</div>
        </div>
        <div className="kpi">
          <div className="kpi-n">
            {kpis.inspections}
            {kpis.expected != null && <span className="kpi-of"> / {kpis.expected}</span>}
          </div>
          <div className="kpi-l">Checklists done</div>
        </div>
        {missed != null && (
          <div className="kpi">
            <div className={`kpi-n ${missed > 0 ? 'bad' : 'good'}`}>{missed}</div>
            <div className="kpi-l">Missed checklists</div>
          </div>
        )}
        <div className="kpi">
          <div className={`kpi-n ${kpis.flags > 0 ? 'bad' : ''}`}>{kpis.flags}</div>
          <div className="kpi-l">Failed items</div>
        </div>
      </div>

      <div className="card section-card">
        <h3 className="card-h">By checklist</h3>
        {sections.map((sec) => (
          <div key={sec.section} className="section-row">
            <div className="section-row-head">
              <span className="section-row-name">{SECTION_NAMES[sec.section]}</span>
              {sec.pct != null ? (
                <span className={`score-pill ${scoreClass(sec.pct)}`}>{sec.pct}%</span>
              ) : (
                <span className="score-pill">no checks</span>
              )}
            </div>
            <div className="section-row-meta">
              {doneText(sec.done, sec.expected)}
              {sec.expected != null && sec.done < sec.expected && (
                <span className="section-row-missed"> · {sec.expected - sec.done} missed</span>
              )}
              {sec.flags > 0 && ` · ${sec.flags} failed item${sec.flags === 1 ? '' : 's'}`}
            </div>
            {sec.topIssue && (
              <button className="section-row-issue" onClick={() => openOffender(sec.topIssue.label)}>
                Most failed: <strong>{sec.topIssue.label}</strong> ({sec.topIssue.fails}×)
              </button>
            )}
          </div>
        ))}
      </div>

      {scorecard.length > 1 && (
        <div className="card scorecard-card">
          <h3 className="card-h">Stores by checklist</h3>
          <table className="scorecard">
            <thead>
              <tr>
                <th />
                {sections.map((sec) => (
                  <th key={sec.section}>{SECTION_SHORT[sec.section]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {scorecard.map((row) => (
                <tr key={row.outletId}>
                  <th scope="row">{row.store}</th>
                  {row.sections.map((c) => (
                    <td key={c.section}>
                      {c.pct != null ? (
                        <span className={`score-pill ${scoreClass(c.pct)}`}>{c.pct}%</span>
                      ) : (
                        <span className="score-pill">—</span>
                      )}
                      <span className="scorecard-done">{c.expected ? `${c.done}/${c.expected}` : c.done ? `${c.done}×` : ''}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="insights-grid">
        <div className="card">
          <h3 className="card-h">Score trend</h3>
          <div className="chart-legend">
            {chartSeries.map((s, i) => (
              <span key={s.store}>
                <span className="swatch" style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }} />
                {s.store}
              </span>
            ))}
          </div>
          {combined && <p className="heat-hint">Average of {trend.series.length} stores — pick a store above to see its own line.</p>}
          {trend.dates.length > 0 ? (
            <TrendChart dates={trend.dates} series={chartSeries} colors={SERIES_COLORS} />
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
          {heatmap.rows.length > 3 && <p className="heat-hint">Swipe sideways for more stores →</p>}
          <div className="heat-wrap">
            <table className="heat">
              <thead>
                <tr>
                  <th />
                  {heatmap.rows.map((r) => (
                    <th key={r.store} title={r.store}>{r.store}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {heatmap.categories.map((cat, ci) => (
                  <tr key={cat}>
                    <td className="heat-cat" title={cat}>{cat}</td>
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
