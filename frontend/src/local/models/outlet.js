/**
 * local/models/ — ported verbatim from backend/src/models/ (same SQL, runs on PGlite).
 * models/outlet.js
 *
 * Query functions for the outlets ("stores") table.
 *
 * "Remove" is a soft delete (active = FALSE), same pattern as users — a store
 * can't be hard-deleted once it has submissions (FK), and we want its history
 * to stay viewable. Removed stores drop out of the login/submit pickers but
 * remain in the admin store manager so they can be restored.
 */

import { getPool } from '../db.js';

/**
 * listOutlets()
 *   Params:  none
 *   Returns: Promise<Array<{id, name, created_at}>>
 *   Purpose: Active stores only. Populates the outlet picker on the login
 *            screen and the store list staff pick from to submit a checklist.
 */
async function listOutlets() {
  const pool = getPool();
  const { rows } = await pool.query(
    'SELECT id, name, created_at FROM outlets WHERE active = TRUE ORDER BY name ASC'
  );
  return rows;
}

/**
 * listOutletsAdmin()
 *   Params:  none
 *   Returns: Promise<Array<{id, name, active, created_at}>>
 *   Purpose: All stores incl. removed ones, for the admin store manager.
 *            Active first, then by name, so live stores sit at the top.
 */
async function listOutletsAdmin() {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT o.id, o.name, o.active, o.manager_email, o.created_at,
            (SELECT count(*) FROM submissions s WHERE s.outlet_id = o.id)::int AS inspections
     FROM outlets o
     ORDER BY o.active DESC, o.name ASC`
  );
  return rows;
}

/**
 * getOutletById(outletId)
 *   Params:  outletId (number)
 *   Returns: Promise<{id, name, active, created_at} | null>
 *   Purpose: Fetches a single store by id (any status — reports still need the
 *            name of a removed store). Returns null if not found — callers
 *            should treat that as a 404, not throw.
 */
async function getOutletById(outletId) {
  const pool = getPool();
  const { rows } = await pool.query(
    'SELECT id, name, active, manager_email, created_at FROM outlets WHERE id = $1',
    [outletId]
  );
  return rows[0] || null;
}

/**
 * getOutletByName(name)
 *   Params:  name (string)
 *   Returns: Promise<{id} | null>
 *   Purpose: Case-insensitive name lookup used to reject duplicate store names
 *            on create/rename (checks active AND removed stores).
 */
async function getOutletByName(name) {
  const pool = getPool();
  const { rows } = await pool.query(
    'SELECT id FROM outlets WHERE lower(name) = lower($1)',
    [name]
  );
  return rows[0] || null;
}

/**
 * createOutlet(name)
 *   Params:  name (string) — store/branch name
 *   Returns: Promise<{id, name, active, created_at}>
 *   Purpose: Inserts a new store. Admin only. Callers should reject duplicate
 *            names first via getOutletByName.
 */
async function createOutlet(name, managerEmail = null) {
  const pool = getPool();
  const { rows } = await pool.query(
    `INSERT INTO outlets (name, manager_email) VALUES ($1, $2)
     RETURNING id, name, active, manager_email, created_at`,
    [name, managerEmail || null]
  );
  return rows[0];
}

/**
 * updateOutlet(id, name, managerEmail)
 *   Params:  id (number), name (string), managerEmail (string|null)
 *   Returns: Promise<{id, name, active, manager_email, created_at} | null>
 *   Purpose: Updates a store's name and manager email. Returns null if the id
 *            doesn't exist. Pass managerEmail null/'' to clear it.
 */
async function updateOutlet(id, name, managerEmail = null) {
  const pool = getPool();
  const { rows } = await pool.query(
    `UPDATE outlets SET name = $2, manager_email = $3 WHERE id = $1
     RETURNING id, name, active, manager_email, created_at`,
    [id, name, managerEmail || null]
  );
  return rows[0] || null;
}

/**
 * setOutletActive(id, active)
 *   Params:  id (number), active (boolean)
 *   Returns: Promise<{id, name, active, created_at} | null>
 *   Purpose: Soft remove (active=false) / restore (active=true). Returns null
 *            if the id doesn't exist.
 */
async function setOutletActive(id, active) {
  const pool = getPool();
  const { rows } = await pool.query(
    'UPDATE outlets SET active = $2 WHERE id = $1 RETURNING id, name, active, created_at',
    [id, active]
  );
  return rows[0] || null;
}

/**
 * countOutletSubmissions(id)
 *   Params:  id (number)
 *   Returns: Promise<number> — how many checklist submissions reference this store
 *   Purpose: A store's "inspection history". Guards permanent delete — a store
 *            with submissions can't be hard-deleted (FK), so we block it.
 */
async function countOutletSubmissions(id) {
  const pool = getPool();
  const { rows } = await pool.query(
    'SELECT count(*)::int AS n FROM submissions WHERE outlet_id = $1',
    [id]
  );
  return rows[0].n;
}

/**
 * deleteOutlet(id)
 *   Params:  id (number)
 *   Returns: Promise<{id} | null>
 *   Purpose: Permanent hard delete. Only safe when the store has no submissions
 *            (and no users) referencing it — callers must check first. Returns
 *            null if the id didn't exist.
 */
async function deleteOutlet(id) {
  const pool = getPool();
  const { rows } = await pool.query('DELETE FROM outlets WHERE id = $1 RETURNING id', [id]);
  return rows[0] || null;
}

export {
  listOutlets,
  listOutletsAdmin,
  getOutletById,
  getOutletByName,
  createOutlet,
  updateOutlet,
  setOutletActive,
  countOutletSubmissions,
  deleteOutlet,
};
