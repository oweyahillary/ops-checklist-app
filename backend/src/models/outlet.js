/**
 * models/outlet.js
 *
 * Query functions for the outlets ("stores") table.
 *
 * "Remove" is a soft delete (active = FALSE), same pattern as users — a store
 * can't be hard-deleted once it has submissions (FK), and we want its history
 * to stay viewable. Removed stores drop out of the login/submit pickers but
 * remain in the admin store manager so they can be restored.
 */

const { getPool } = require('../config/db');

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
    'SELECT id, name, active, created_at FROM outlets ORDER BY active DESC, name ASC'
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
    'SELECT id, name, active, created_at FROM outlets WHERE id = $1',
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
async function createOutlet(name) {
  const pool = getPool();
  const { rows } = await pool.query(
    'INSERT INTO outlets (name) VALUES ($1) RETURNING id, name, active, created_at',
    [name]
  );
  return rows[0];
}

/**
 * renameOutlet(id, name)
 *   Params:  id (number), name (string)
 *   Returns: Promise<{id, name, active, created_at} | null>
 *   Purpose: Renames a store. Returns null if the id doesn't exist.
 */
async function renameOutlet(id, name) {
  const pool = getPool();
  const { rows } = await pool.query(
    'UPDATE outlets SET name = $2 WHERE id = $1 RETURNING id, name, active, created_at',
    [id, name]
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

module.exports = {
  listOutlets,
  listOutletsAdmin,
  getOutletById,
  getOutletByName,
  createOutlet,
  renameOutlet,
  setOutletActive,
};
