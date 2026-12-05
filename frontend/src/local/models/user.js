/**
 * local/models/ — ported verbatim from backend/src/models/ (same SQL, runs on PGlite).
 * models/user.js
 *
 * Query functions for the users table, plus PIN hashing helpers.
 * PINs are short numeric codes (not passwords) so staff can log in fast on
 * a shared tablet/phone at the outlet — hashed with bcrypt same as a
 * password would be, just a shorter/simpler input.
 */

import bcrypt from 'bcryptjs';
import { getPool } from '../db.js';

// Lower than the server (10): bcryptjs runs in the WebView and login checks
// every user's hash. Hashes stay standard bcrypt, so they verify on a server too.
const SALT_ROUNDS = 8;

/**
 * hashPin(pin)
 *   Params:  pin (string) — raw PIN, e.g. "4821"
 *   Returns: Promise<string> — bcrypt hash
 *   Purpose: Used when creating/resetting a user's PIN. Never store a raw
 *            PIN anywhere, including logs.
 */
async function hashPin(pin) {
  return bcrypt.hash(pin, SALT_ROUNDS);
}

/**
 * verifyPin(pin, pinHash)
 *   Params:  pin (string) — raw PIN entered at login
 *            pinHash (string) — stored bcrypt hash from users.pin_hash
 *   Returns: Promise<boolean>
 *   Purpose: Compares a login attempt against the stored hash. Use this
 *            instead of ever decrypting/comparing raw PINs.
 */
async function verifyPin(pin, pinHash) {
  return bcrypt.compare(pin, pinHash);
}

/**
 * listUsersByOutlet(outletId)
 *   Params:  outletId (number)
 *   Returns: Promise<Array<{id, name, role}>>
 *   Purpose: Populates the "who are you" staff picker after an outlet is
 *            selected at login. Excludes pin_hash — never return it to
 *            the client.
 */
async function listUsersByOutlet(outletId) {
  const pool = getPool();
  const { rows } = await pool.query(
    'SELECT id, name, role FROM users WHERE outlet_id = $1 ORDER BY name ASC',
    [outletId]
  );
  return rows;
}

/**
 * getUserById(userId)
 *   Params:  userId (number)
 *   Returns: Promise<{id, outlet_id, name, role, pin_hash} | null>
 *   Purpose: Internal lookup used during login/auth verification. Includes
 *            pin_hash — callers must strip it before sending anything to
 *            the client.
 */
async function getUserById(userId) {
  const pool = getPool();
  const { rows } = await pool.query(
    'SELECT id, outlet_id, name, role, pin_hash FROM users WHERE id = $1',
    [userId]
  );
  return rows[0] || null;
}

/**
 * findByPin(pin, preferIds)
 *   Params:  pin (string) — raw PIN entered at login
 *            preferIds (number[]) — user ids to try first (recent logins)
 *   Returns: Promise<{id, outlet_id, name, role, pin_hash} | null>
 *   Purpose: PIN-only login — the PIN alone identifies the user (no username
 *            step). Checks the PIN against every user's hash and returns the
 *            match. Fine for a handful of users; PINs must be unique. Callers
 *            must strip pin_hash before responding to the client.
 */
async function findByPin(pin, preferIds = []) {
  const pool = getPool();
  const { rows } = await pool.query('SELECT id, outlet_id, name, role, pin_hash FROM users WHERE active = TRUE');
  // Each check is a slow bcrypt compare on a phone: try the people who
  // usually log in on this device first, so a normal login is one compare.
  const rank = (u) => {
    const i = preferIds.indexOf(u.id);
    return i === -1 ? preferIds.length : i;
  };
  rows.sort((a, b) => rank(a) - rank(b));
  for (const u of rows) {
    if (await verifyPin(pin, u.pin_hash)) return u;
  }
  return null;
}

/** listUsers() — all users (never pin_hash), for the admin user manager. */
async function listUsers() {
  const pool = getPool();
  const { rows } = await pool.query(
    'SELECT id, name, role, email, active FROM users ORDER BY active DESC, role, name'
  );
  return rows;
}

/**
 * listAdminEmails() -> Promise<string[]>
 *   Emails of ACTIVE admins that have one set. These are the report-notification
 *   recipients — because it reads live from the users table, deactivating or
 *   deleting an admin automatically stops their emails.
 */
async function listAdminEmails() {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT email FROM users
     WHERE role = 'admin' AND active = TRUE AND email IS NOT NULL AND email <> ''`
  );
  return rows.map((r) => r.email);
}

/** setUserActive(id, active) — deactivate/reactivate a login (soft, keeps history). */
async function setUserActive(id, active) {
  const pool = getPool();
  const { rows } = await pool.query(
    'UPDATE users SET active = $2 WHERE id = $1 RETURNING id, name, role, active',
    [id, active]
  );
  return rows[0] || null;
}

/** updateUser(id, {name, role, email}) — edit name/role/email (not the PIN). */
async function updateUser(id, { name, role, email }) {
  const pool = getPool();
  const { rows } = await pool.query(
    'UPDATE users SET name = $2, role = $3, email = $4 WHERE id = $1 RETURNING id, name, role, email, active',
    [id, name, role, email || null]
  );
  return rows[0] || null;
}

/** resetPin(id, pin) — set a new PIN (hashed). Caller must ensure it's unique. */
async function resetPin(id, pin) {
  const pool = getPool();
  const pinHash = await hashPin(pin);
  const { rows } = await pool.query(
    'UPDATE users SET pin_hash = $2 WHERE id = $1 RETURNING id, name, role, active',
    [id, pinHash]
  );
  return rows[0] || null;
}

/**
 * createUser({ outletId, name, role, pin })
 *   Params:  outletId (number), name (string), role (string: 'staff'|'manager'|'admin'), pin (string, raw)
 *   Returns: Promise<{id, outlet_id, name, role}>
 *   Purpose: Hashes the PIN and inserts a new user. Used by admin setup
 *            when onboarding staff at an outlet. Response omits pin_hash.
 */
async function createUser({ outletId, name, role, pin, email }) {
  const pinHash = await hashPin(pin);
  const pool = getPool();
  const { rows } = await pool.query(
    `INSERT INTO users (outlet_id, name, role, pin_hash, email)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, outlet_id, name, role, email`,
    [outletId, name, role, pinHash, email || null]
  );
  return rows[0];
}

export {
  hashPin,
  verifyPin,
  listUsersByOutlet,
  getUserById,
  findByPin,
  listUsers,
  listAdminEmails,
  setUserActive,
  updateUser,
  resetPin,
  createUser,
};
