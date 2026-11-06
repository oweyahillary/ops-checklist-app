/**
 * local/models/ — ported verbatim from backend/src/models/ (same SQL, runs on PGlite).
 * models/inspection.js
 *
 * Read models for the store-based inspection browsing flow:
 *   - a stores summary (each outlet + its latest inspection + score)
 *   - a store's inspection history (one row per date, score per section)
 *   - a full inspection report (every item, pass and fail, with photos)
 *
 * An "inspection" here = one store on one date (its opening/shift/closing
 * submissions together). "Passed" = an answer that isn't flagged; the score
 * for a section/day is passed / total answered.
 */

import { getPool } from '../db.js';

const SECTION_ORDER = "CASE s.section WHEN 'opening' THEN 1 WHEN 'shift' THEN 2 WHEN 'closing' THEN 3 ELSE 4 END";

function pct(passed, total) {
  return total ? Math.round((100 * passed) / total) : null;
}

/**
 * listOutletsSummary() -> [{ outletId, name, lastDate, passed, total, pct, flags }]
 * One row per outlet (even with no inspections yet), with its most recent
 * inspection date and that day's score + flag count. Powers the Stores list.
 */
async function listOutletsSummary() {
  const pool = getPool();
  const { rows } = await pool.query(
    `WITH per AS (
       SELECT s.outlet_id, s.shift_date AS date,
              COUNT(sa.id) AS total,
              COUNT(sa.id) FILTER (WHERE NOT sa.flagged) AS passed,
              COUNT(sa.id) FILTER (WHERE sa.flagged) AS flags
       FROM submissions s
       JOIN submission_answers sa ON sa.submission_id = s.id
       GROUP BY s.outlet_id, s.shift_date
     ),
     latest AS (
       SELECT DISTINCT ON (outlet_id) outlet_id, date, total, passed, flags
       FROM per ORDER BY outlet_id, date DESC
     )
     SELECT o.id, o.name, l.date AS last_date, l.total, l.passed, l.flags
     FROM outlets o
     LEFT JOIN latest l ON l.outlet_id = o.id
     WHERE o.active = TRUE
     ORDER BY o.name`
  );
  return rows.map((r) => {
    const total = r.total === null ? null : Number(r.total);
    const passed = r.passed === null ? null : Number(r.passed);
    return {
      outletId: r.id,
      name: r.name,
      lastDate: r.last_date,
      passed,
      total,
      pct: total ? pct(passed, total) : null,
      flags: r.flags === null ? 0 : Number(r.flags),
    };
  });
}

/**
 * listInspectionsForOutlet(outletId)
 *   -> [{ date, sections: { opening?, shift?, closing? }, overall }]
 * where each section/overall is { passed, total, pct }. Newest date first.
 */
async function listInspectionsForOutlet(outletId) {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT s.shift_date AS date, s.section,
            COUNT(sa.id) AS total,
            COUNT(sa.id) FILTER (WHERE NOT sa.flagged) AS passed
     FROM submissions s
     JOIN submission_answers sa ON sa.submission_id = s.id
     WHERE s.outlet_id = $1
     GROUP BY s.shift_date, s.section
     ORDER BY s.shift_date DESC`,
    [outletId]
  );

  const byDate = new Map();
  for (const r of rows) {
    if (!byDate.has(r.date)) byDate.set(r.date, { date: r.date, sections: {}, passed: 0, total: 0 });
    const d = byDate.get(r.date);
    const passed = Number(r.passed);
    const total = Number(r.total);
    d.sections[r.section] = { passed, total, pct: pct(passed, total) };
    d.passed += passed;
    d.total += total;
  }

  return [...byDate.values()].map((d) => ({
    date: d.date,
    sections: d.sections,
    overall: { passed: d.passed, total: d.total, pct: pct(d.passed, d.total) },
  }));
}

/**
 * getInspectionReport(outletId, date)
 *   -> { outletId, outletName, date, overall, sections: [
 *          { section, score, groups: [{ category, items: [
 *              { label, answer, flagged, comment, photoIds } ] }] } ] }
 *      | null if nothing was submitted for that store/date.
 * The FULL report: every answered item, passed and failed, with photo ids.
 */
async function getInspectionReport(outletId, date) {
  const pool = getPool();
  const { rows: outletRows } = await pool.query('SELECT id, name FROM outlets WHERE id = $1', [outletId]);
  const outlet = outletRows[0];
  if (!outlet) return null;

  const { rows } = await pool.query(
    `SELECT s.section, ci.label, ci.category, ci.sort_order,
            sa.answer, sa.flagged, sa.comment,
            COALESCE((SELECT array_agg(att.id ORDER BY att.id)
                      FROM attachments att WHERE att.submission_answer_id = sa.id), '{}') AS photo_ids
     FROM submissions s
     JOIN submission_answers sa ON sa.submission_id = s.id
     JOIN checklist_items ci ON ci.id = sa.checklist_item_id
     WHERE s.outlet_id = $1 AND s.shift_date = $2
     ORDER BY ${SECTION_ORDER}, ci.sort_order`,
    [outletId, date]
  );
  if (rows.length === 0) return null;

  const sectionsMap = new Map();
  let oPass = 0;
  let oTotal = 0;
  for (const r of rows) {
    if (!sectionsMap.has(r.section)) {
      sectionsMap.set(r.section, { section: r.section, passed: 0, total: 0, groups: new Map() });
    }
    const sec = sectionsMap.get(r.section);
    const passed = !r.flagged;
    sec.total += 1;
    oTotal += 1;
    if (passed) {
      sec.passed += 1;
      oPass += 1;
    }
    const cat = r.category || 'Other';
    if (!sec.groups.has(cat)) sec.groups.set(cat, { category: cat, items: [] });
    sec.groups.get(cat).items.push({
      label: r.label,
      answer: r.answer,
      flagged: r.flagged,
      comment: r.comment,
      photoIds: r.photo_ids,
    });
  }

  const sections = [...sectionsMap.values()].map((s) => ({
    section: s.section,
    score: { passed: s.passed, total: s.total, pct: pct(s.passed, s.total) },
    groups: [...s.groups.values()],
  }));

  return {
    outletId: outlet.id,
    outletName: outlet.name,
    date,
    overall: { passed: oPass, total: oTotal, pct: pct(oPass, oTotal) },
    sections,
  };
}

export { listOutletsSummary, listInspectionsForOutlet, getInspectionReport };
