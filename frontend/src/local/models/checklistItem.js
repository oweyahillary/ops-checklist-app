/**
 * local/models/ — ported verbatim from backend/src/models/ (same SQL, runs on PGlite).
 * models/checklistItem.js
 *
 * Query functions for the checklist_items table (seeded via
 * scripts/extract_checklist_items.py — see docs/seed_checklist_items.sql).
 */

import { getPool } from '../db.js';

/**
 * listItemsBySection(section)
 *   Params:  section (string: 'opening' | 'shift' | 'closing')
 *   Returns: Promise<Array<{id, label, sort_order, expectedAnswer, category}>>
 *   Purpose: Returns the active items for a section, in display order.
 *            This is what the frontend calls to render the checklist form
 *            before the user answers anything. `expectedAnswer` (bool) is the
 *            compliant answer — true for almost every item ("Yes" is good),
 *            false for negatively phrased items where "Yes" is the problem —
 *            so the form knows which answer to flag and require a comment on.
 *            `category` (string) is the accordion group the item is shown in.
 */
async function listItemsBySection(section) {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT id, label, sort_order, expected_answer AS "expectedAnswer", category,
            requires_evidence AS "requiresEvidence"
     FROM checklist_items
     WHERE section = $1 AND active = TRUE
     ORDER BY sort_order ASC`,
    [section]
  );
  return rows;
}

/**
 * getItemIdsBySection(section)
 *   Params:  section (string)
 *   Returns: Promise<Set<number>>
 *   Purpose: Internal helper used by the submission model to validate that
 *            every answer submitted actually belongs to the claimed
 *            section, before writing anything to the DB.
 */
async function getItemIdsBySection(section) {
  const items = await listItemsBySection(section);
  return new Set(items.map((i) => i.id));
}

/**
 * getExpectedAnswersBySection(section)
 *   Params:  section (string)
 *   Returns: Promise<Map<number, boolean>> — checklistItemId -> expected_answer
 *   Purpose: Internal helper used by the submission model to decide, per
 *            answer, whether it's flagged (answer !== expected_answer).
 */
async function getExpectedAnswersBySection(section) {
  const items = await listItemsBySection(section);
  return new Map(items.map((i) => [i.id, i.expectedAnswer]));
}

const SECTION_RANK = "CASE section WHEN 'opening' THEN 1 WHEN 'shift' THEN 2 WHEN 'closing' THEN 3 ELSE 4 END";
const ITEM_COLS =
  'id, section, label, category, sort_order AS "sortOrder", expected_answer AS "expectedAnswer", requires_evidence AS "requiresEvidence", active';

/** listAllItems() — every item (active and inactive), for the admin manager. */
async function listAllItems() {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT ${ITEM_COLS} FROM checklist_items ORDER BY ${SECTION_RANK}, sort_order`
  );
  return rows;
}

/** createItem({section, category, label, expectedAnswer, requiresEvidence}) — appended to its section. */
async function createItem({ section, category, label, expectedAnswer = true, requiresEvidence = false }) {
  const pool = getPool();
  const { rows: mx } = await pool.query(
    'SELECT COALESCE(max(sort_order), 0) + 1 AS next FROM checklist_items WHERE section = $1',
    [section]
  );
  const { rows } = await pool.query(
    `INSERT INTO checklist_items (section, label, sort_order, expected_answer, requires_evidence, category, active)
     VALUES ($1, $2, $3, $4, $5, $6, TRUE)
     RETURNING ${ITEM_COLS}`,
    [section, label, mx[0].next, expectedAnswer, requiresEvidence, category]
  );
  return rows[0];
}

/** updateItem(id, {label, category, expectedAnswer, requiresEvidence}) — section/order unchanged. */
async function updateItem(id, { label, category, expectedAnswer, requiresEvidence }) {
  const pool = getPool();
  const { rows } = await pool.query(
    `UPDATE checklist_items
     SET label = $2, category = $3, expected_answer = $4, requires_evidence = $5
     WHERE id = $1
     RETURNING ${ITEM_COLS}`,
    [id, label, category, expectedAnswer, requiresEvidence]
  );
  return rows[0] || null;
}

/** setItemActive(id, active) — soft delete / restore (keeps historical answers valid). */
async function setItemActive(id, active) {
  const pool = getPool();
  const { rows } = await pool.query(
    `UPDATE checklist_items SET active = $2 WHERE id = $1 RETURNING ${ITEM_COLS}`,
    [id, active]
  );
  return rows[0] || null;
}

/** moveItem(id, 'up'|'down') — swap sort_order with the neighbour in the same section. */
async function moveItem(id, direction) {
  const pool = getPool();
  const { rows: cur } = await pool.query(
    'SELECT id, section, sort_order FROM checklist_items WHERE id = $1',
    [id]
  );
  if (!cur[0]) return null;
  const { section, sort_order } = cur[0];
  const op = direction === 'up' ? '<' : '>';
  const dir = direction === 'up' ? 'DESC' : 'ASC';
  const { rows: nb } = await pool.query(
    `SELECT id, sort_order FROM checklist_items
     WHERE section = $1 AND sort_order ${op} $2 ORDER BY sort_order ${dir} LIMIT 1`,
    [section, sort_order]
  );
  if (!nb[0]) return { id, moved: false };
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE checklist_items SET sort_order = $2 WHERE id = $1', [id, nb[0].sort_order]);
    await client.query('UPDATE checklist_items SET sort_order = $2 WHERE id = $1', [nb[0].id, sort_order]);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
  return { id, moved: true };
}

/** renameCategory(section, from, to) — rename a category across a section. */
async function renameCategory(section, from, to) {
  const pool = getPool();
  const { rowCount } = await pool.query(
    'UPDATE checklist_items SET category = $3 WHERE section = $1 AND category = $2',
    [section, from, to]
  );
  return { renamed: rowCount };
}

export {
  listItemsBySection,
  getItemIdsBySection,
  getExpectedAnswersBySection,
  listAllItems,
  createItem,
  updateItem,
  setItemActive,
  moveItem,
  renameCategory,
};
