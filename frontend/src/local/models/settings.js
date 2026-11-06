/**
 * local/models/ — ported verbatim from backend/src/models/ (same SQL, runs on PGlite).
 * models/settings.js — key/value app settings.
 *
 * getSettings() returns a typed object; setSetting persists a value. Currently:
 *   require_photo_all (bool) — when true, every answered checklist item needs a
 *   photo before the checklist can be submitted.
 */

import { getPool } from '../db.js';

const DEFAULTS = { require_photo_all: false };

async function getSettings() {
  const pool = getPool();
  const { rows } = await pool.query('SELECT key, value FROM app_settings');
  const out = { ...DEFAULTS };
  for (const r of rows) {
    out[r.key] = r.value === 'true' ? true : r.value === 'false' ? false : r.value;
  }
  return out;
}

async function setSetting(key, value) {
  const pool = getPool();
  const stored = typeof value === 'boolean' ? String(value) : String(value);
  await pool.query(
    `INSERT INTO app_settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [key, stored]
  );
  return getSettings();
}

export { getSettings, setSetting };
