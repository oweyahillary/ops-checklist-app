/**
 * local/models/ — ported verbatim from backend/src/models/ (same SQL, runs on PGlite).
 * models/insights.js
 *
 * Aggregations for the analytics dashboard: headline KPIs, per-store score
 * trend, store league, most-failed questions, a store × category pass-rate
 * heatmap, and today's submission status. Plus listFlags() to drill into the
 * flagged occurrences behind a chart element. "Passed" = an answer not flagged.
 * Optional filters: `days` (how many days back, today included — 1 = today)
 * and `outletId` (one store). Today's status ignores them.
 */

import { getPool } from '../db.js';

const SECTIONS = ['opening', 'shift', 'closing'];
const CAT_ORDER =
  "min(CASE ci.section WHEN 'opening' THEN 0 WHEN 'shift' THEN 100 WHEN 'closing' THEN 200 ELSE 300 END + ci.sort_order)";

async function getInsights(days, outletId) {
  const pool = getPool();
  // days = how many days back, today included (1 = today only); outletId = one store.
  const conds = [];
  const p = [];
  if (days) {
    p.push(Number(days));
    conds.push(`s.shift_date > CURRENT_DATE - $${p.length}::int`);
  }
  if (outletId) {
    p.push(Number(outletId));
    conds.push(`s.outlet_id = $${p.length}`);
  }
  const filter = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

  const kpis = (
    await pool.query(
      `SELECT count(DISTINCT s.id)::int AS inspections,
              count(*) FILTER (WHERE sa.flagged)::int AS flags,
              COALESCE(round(100.0 * count(*) FILTER (WHERE NOT sa.flagged) / NULLIF(count(*), 0)), 0)::int AS compliance,
              (SELECT count(*) FROM attachments att
                 JOIN submission_answers sa ON sa.id = att.submission_answer_id
                 JOIN submissions s ON s.id = sa.submission_id
                 ${filter})::int AS photos
       FROM submission_answers sa
       JOIN submissions s ON s.id = sa.submission_id
       ${filter}`,
      p
    )
  ).rows[0];

  const trendRows = (
    await pool.query(
      `SELECT o.name AS store, s.shift_date AS date,
              round(100.0 * count(*) FILTER (WHERE NOT sa.flagged) / count(*))::int AS pct
       FROM submission_answers sa
       JOIN submissions s ON s.id = sa.submission_id
       JOIN outlets o ON o.id = s.outlet_id
       ${filter}
       GROUP BY o.name, s.shift_date
       ORDER BY s.shift_date`,
      p
    )
  ).rows;
  const dates = [...new Set(trendRows.map((r) => r.date))].sort();
  const storeNames = [...new Set(trendRows.map((r) => r.store))];
  const byStoreDate = {};
  for (const r of trendRows) (byStoreDate[r.store] ||= {})[r.date] = r.pct;
  const series = storeNames.map((store) => ({
    store,
    points: dates.map((d) => (byStoreDate[store][d] ?? null)),
  }));

  const league = (
    await pool.query(
      `SELECT o.id AS "outletId", o.name,
              round(100.0 * count(*) FILTER (WHERE NOT sa.flagged) / count(*))::int AS pct
       FROM submission_answers sa
       JOIN submissions s ON s.id = sa.submission_id
       JOIN outlets o ON o.id = s.outlet_id
       ${filter}
       GROUP BY o.id, o.name
       ORDER BY pct DESC`,
      p
    )
  ).rows;

  const offenders = (
    await pool.query(
      `SELECT ci.label, count(*) FILTER (WHERE sa.flagged)::int AS fails
       FROM submission_answers sa
       JOIN submissions s ON s.id = sa.submission_id
       JOIN checklist_items ci ON ci.id = sa.checklist_item_id
       ${filter}
       GROUP BY ci.label
       HAVING count(*) FILTER (WHERE sa.flagged) > 0
       ORDER BY fails DESC
       LIMIT 8`,
      p
    )
  ).rows;

  const heatRows = (
    await pool.query(
      `SELECT o.name AS store, ci.category,
              round(100.0 * count(*) FILTER (WHERE NOT sa.flagged) / count(*))::int AS pct,
              ${CAT_ORDER} AS ord
       FROM submission_answers sa
       JOIN submissions s ON s.id = sa.submission_id
       JOIN outlets o ON o.id = s.outlet_id
       JOIN checklist_items ci ON ci.id = sa.checklist_item_id
       ${filter}
       GROUP BY o.name, ci.category
       ORDER BY ord`,
      p
    )
  ).rows;
  const categories = [];
  const seen = new Set();
  for (const r of heatRows) {
    if (!seen.has(r.category)) {
      seen.add(r.category);
      categories.push(r.category);
    }
  }
  const heatByStore = {};
  for (const r of heatRows) (heatByStore[r.store] ||= {})[r.category] = r.pct;
  const heatmap = {
    categories,
    rows: league.map((l) => ({
      store: l.name,
      outletId: l.outletId,
      values: categories.map((c) => (heatByStore[l.name]?.[c] ?? null)),
    })),
  };

  // Today's submission status (independent of the range filter).
  const todayRows = (
    await pool.query(
      `SELECT o.name AS store, s.section, count(*) FILTER (WHERE sa.flagged)::int AS flags
       FROM submissions s
       JOIN outlets o ON o.id = s.outlet_id
       JOIN submission_answers sa ON sa.submission_id = s.id
       WHERE s.shift_date = CURRENT_DATE
       GROUP BY o.name, s.section`
    )
  ).rows;
  const allOutlets = (await pool.query('SELECT name FROM outlets WHERE active = TRUE ORDER BY name')).rows.map((r) => r.name);
  const doneMap = {};
  for (const r of todayRows) (doneMap[r.store] ||= {})[r.section] = { done: true, flags: r.flags };
  const todayStatus = allOutlets.map((store) => ({
    store,
    sections: SECTIONS.map((sec) => ({ section: sec, ...(doneMap[store]?.[sec] || { done: false, flags: 0 }) })),
  }));

  // Per checklist (opening / shift / closing) and per store × checklist:
  // pass rate, how many were done, failed items, the most-failed question.
  const bySection = (
    await pool.query(
      `SELECT s.section, count(DISTINCT s.id)::int AS done,
              COALESCE(round(100.0 * count(*) FILTER (WHERE NOT sa.flagged) / NULLIF(count(*), 0)), 0)::int AS pct,
              count(*) FILTER (WHERE sa.flagged)::int AS flags
       FROM submission_answers sa
       JOIN submissions s ON s.id = sa.submission_id
       ${filter}
       GROUP BY s.section`,
      p
    )
  ).rows;
  const topBySection = (
    await pool.query(
      `SELECT DISTINCT ON (section) section, label, fails FROM (
         SELECT s.section, ci.label, count(*) FILTER (WHERE sa.flagged)::int AS fails
         FROM submission_answers sa
         JOIN submissions s ON s.id = sa.submission_id
         JOIN checklist_items ci ON ci.id = sa.checklist_item_id
         ${filter}
         GROUP BY s.section, ci.label
         HAVING count(*) FILTER (WHERE sa.flagged) > 0
       ) x
       ORDER BY section, fails DESC, label`,
      p
    )
  ).rows;
  const cells = (
    await pool.query(
      `SELECT o.id AS "outletId", o.name, s.section, count(DISTINCT s.id)::int AS done,
              round(100.0 * count(*) FILTER (WHERE NOT sa.flagged) / count(*))::int AS pct
       FROM submission_answers sa
       JOIN submissions s ON s.id = sa.submission_id
       JOIN outlets o ON o.id = s.outlet_id
       ${filter}
       GROUP BY o.id, o.name, s.section`,
      p
    )
  ).rows;

  // Expected checklists in the range: one of each, per day, per active store.
  const storeRows = (
    await pool.query(
      outletId ? 'SELECT id, name FROM outlets WHERE id = $1' : 'SELECT id, name FROM outlets WHERE active = TRUE ORDER BY name',
      outletId ? [Number(outletId)] : []
    )
  ).rows;
  const perStoreSection = days ? Number(days) : null;
  kpis.expected = perStoreSection ? storeRows.length * SECTIONS.length * perStoreSection : null;

  const sections = SECTIONS.map((section) => {
    const r = bySection.find((x) => x.section === section);
    const top = topBySection.find((x) => x.section === section);
    return {
      section,
      done: r ? r.done : 0,
      expected: perStoreSection ? storeRows.length * perStoreSection : null,
      pct: r ? r.pct : null,
      flags: r ? r.flags : 0,
      topIssue: top ? { label: top.label, fails: top.fails } : null,
    };
  });

  const scoreNames = new Map(storeRows.map((o) => [o.id, o.name]));
  for (const c of cells) if (!scoreNames.has(c.outletId)) scoreNames.set(c.outletId, c.name);
  const scorecard = [...scoreNames.entries()].map(([id, name]) => ({
    outletId: id,
    store: name,
    sections: SECTIONS.map((section) => {
      const c = cells.find((x) => x.outletId === id && x.section === section);
      return { section, done: c ? c.done : 0, expected: perStoreSection, pct: c ? c.pct : null };
    }),
  }));

  return { kpis, trend: { dates, series }, league, offenders, heatmap, todayStatus, sections, scorecard };
}

/**
 * listFlags({ label, outletId, category, days }) -> flagged occurrences,
 * newest first — the drill-down behind an offender bar or a heatmap cell.
 */
async function listFlags({ label, outletId, category, days } = {}) {
  const pool = getPool();
  const conds = ['sa.flagged = TRUE'];
  const params = [];
  const add = (val, sql) => {
    params.push(val);
    conds.push(sql.replace('$$', `$${params.length}`));
  };
  if (label) add(label, 'ci.label = $$');
  if (outletId) add(Number(outletId), 's.outlet_id = $$');
  if (category) add(category, 'ci.category = $$');
  if (days) add(Number(days), 's.shift_date > CURRENT_DATE - $$::int');

  const { rows } = await pool.query(
    `SELECT o.name AS outlet_name, s.section, s.shift_date, ci.label, sa.comment,
            COALESCE((SELECT array_agg(att.id ORDER BY att.id)
                      FROM attachments att WHERE att.submission_answer_id = sa.id), '{}') AS photo_ids
     FROM submission_answers sa
     JOIN submissions s ON s.id = sa.submission_id
     JOIN outlets o ON o.id = s.outlet_id
     JOIN checklist_items ci ON ci.id = sa.checklist_item_id
     WHERE ${conds.join(' AND ')}
     ORDER BY s.shift_date DESC
     LIMIT 100`,
    params
  );
  return rows.map((r) => ({
    outletName: r.outlet_name,
    section: r.section,
    shiftDate: r.shift_date,
    label: r.label,
    comment: r.comment,
    photoIds: r.photo_ids,
  }));
}

export { getInsights, listFlags };
