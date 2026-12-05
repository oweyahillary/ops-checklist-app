/**
 * routes/sync.js — two-way sync with the Android app.
 *
 * The phone keeps its own database (it works offline) and this server is the
 * hub every phone and the website share. Rows are matched by `uuid` (integer
 * ids differ per device); foreign keys travel as the parent's uuid. The list
 * of tables/columns is docs/sync-spec.json, shared with frontend/src/local/sync.js.
 * Change tracking is done in SQL (docs/migrations/2026-12-04_sync.sql): every
 * insert/update stamps sync_seq, every delete writes a tombstone.
 *
 *   POST /api/sync/enroll     { key } -> { deviceToken }  (app's first launch, no PIN)
 *   POST /api/sync/register   admin JWT -> { deviceToken }   (relink from the Sync tab)
 *   GET  /api/sync/pull?since=N             device token -> changes after N
 *   GET  /api/sync/pull?core=1              device token -> all stores/users/questions (new phone)
 *   POST /api/sync/push       { rows, deleted } device token -> { conflicts }
 *   GET  /api/sync/photo/:uuid               device token -> image bytes
 *
 * Conflict rules: the last write to reach the server wins for stores, users,
 * checklist items and settings. A checklist (outlet + section + date) can
 * only be submitted once: if another device got there first, the phone's copy
 * is rejected as 'duplicate' and the phone takes the server's.
 */

const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const { getPool } = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { getAttachment } = require('../models/attachment');
const { notifyIfDayComplete } = require('../services/reportNotifier');
const SPEC = require('../../../docs/sync-spec.json').tables;

const router = express.Router();
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

const JWT_SECRET = process.env.JWT_SECRET;
const DEVICE_TOKEN_EXPIRY = '3650d'; // a linked phone stays linked; rotate JWT_SECRET to revoke all
const PULL_WINDOW = 20000; // sync_seq values per pull page
const TS_FORMAT = `'YYYY-MM-DD"T"HH24:MI:SS.US'`;
const BY_TABLE = Object.fromEntries(SPEC.map((s) => [s.table, s]));

/** Device tokens only work here; requireAuth (middleware/auth.js) refuses them elsewhere. */
function requireDevice(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  try {
    const payload = jwt.verify(token || '', JWT_SECRET);
    if (!payload.device) throw new Error('not a device token');
    req.device = payload;
    next();
  } catch {
    res.status(401).json({ error: 'This phone is not linked (or its link was revoked). Connect it again.' });
  }
}

function deviceTokenFor(req, linkedBy) {
  const deviceName = String((req.body && req.body.deviceName) || 'Android phone').slice(0, 80);
  return jwt.sign({ device: true, deviceName, linkedBy }, JWT_SECRET, { expiresIn: DEVICE_TOKEN_EXPIRY });
}

router.post('/register', requireAuth, requireRole('admin'), (req, res) => {
  res.json({ deviceToken: deviceTokenFor(req, req.user.id) });
});

/**
 * POST /api/sync/enroll  { key, deviceName } -> { deviceToken }
 * How the Android app links itself on first launch, with no PIN: the APK is
 * built with an enrolment key (frontend/.env.android.local, never committed).
 * Only its SHA-256 lives here, so the repo holds nothing secret. To revoke
 * every copy of the app: build with a new key and set SYNC_ENROLL_KEY_SHA256
 * on the server to the new hash (already-linked phones also need JWT_SECRET
 * rotated). Anyone with the APK can enrol, so keep the APK in-house.
 */
const ENROLL_KEY_SHA256 =
  process.env.SYNC_ENROLL_KEY_SHA256 || '97c17fc07b930651eb3f8827f35d302b5b1a62b2d9a5008a70ec472dc2bbfcab';

router.post('/enroll', (req, res) => {
  const key = String((req.body && req.body.key) || '');
  const got = crypto.createHash('sha256').update(key).digest();
  const want = Buffer.from(ENROLL_KEY_SHA256, 'hex');
  if (!key || got.length !== want.length || !crypto.timingSafeEqual(got, want)) {
    return res.status(403).json({ error: 'This app build isn’t allowed to connect to this server.' });
  }
  res.json({ deviceToken: deviceTokenFor(req, null) });
});

// --- pull -----------------------------------------------------------------------

function selectSql(spec) {
  const t = spec.table;
  const fields = [`t.uuid`, ...spec.cols.map((c) => `t.${c}`)];
  for (const c of spec.ts) fields.push(`to_char(t.${c}, ${TS_FORMAT}) AS ${c}`);
  for (const c of spec.dates) fields.push(`t.${c}::text AS ${c}`);
  const joins = spec.fks.map((fk, i) => {
    fields.push(`p${i}.uuid AS ${fk.as}`);
    return `LEFT JOIN ${fk.ref} p${i} ON p${i}.id = t.${fk.col}`;
  });
  // Photos still waiting on the website's form (not yet part of a checklist) stay put.
  const extra = t === 'attachments' ? 'AND t.submission_answer_id IS NOT NULL' : '';
  return `SELECT ${fields.join(', ')} FROM ${t} t ${joins.join(' ')}
          WHERE t.sync_seq > $1 AND t.sync_seq <= $2 ${extra} ORDER BY t.sync_seq`;
}

// ?core=1 — just what a new phone needs to log people in (stores, users,
// checklist questions, settings), all of it in one go; the phone then pulls
// the history normally. The cursor it returns must not be stored.
const CORE_TABLES = new Set(['outlets', 'users', 'checklist_items']);

router.get('/pull', requireDevice, wrap(async (req, res) => {
  const pool = getPool();
  const core = req.query.core === '1';
  const since = core ? 0 : Math.max(0, Number(req.query.since) || 0);
  const { rows: top } = await pool.query(`SELECT last_value, is_called FROM sync_seq`);
  const latest = top[0].is_called ? Number(top[0].last_value) : 0;
  const upto = core ? latest : Math.min(latest, since + PULL_WINDOW);

  const rows = {};
  for (const spec of SPEC) {
    rows[spec.table] = core && !CORE_TABLES.has(spec.table) ? [] : (await pool.query(selectSql(spec), [since, upto])).rows;
  }
  rows.app_settings = (
    await pool.query(`SELECT key, value FROM app_settings WHERE sync_seq > $1 AND sync_seq <= $2`, [since, upto])
  ).rows;
  const deleted = core
    ? []
    : (await pool.query(`SELECT tbl, uuid FROM sync_tombstones WHERE seq > $1 AND seq <= $2 ORDER BY seq`, [since, upto])).rows;

  res.json({ rows, deleted, cursor: upto, more: !core && upto < latest, ...(core ? { core: true } : {}) });
}));

// --- push -----------------------------------------------------------------------

/** Parent ids by uuid, cached per push (parents are applied before children). */
async function resolveFk(client, cache, fk, uuid) {
  if (uuid == null) return null;
  const key = `${fk.ref}:${uuid}`;
  if (!cache.has(key)) {
    const { rows } = await client.query(`SELECT id FROM ${fk.ref} WHERE uuid = $1`, [uuid]);
    cache.set(key, rows[0] ? rows[0].id : undefined);
  }
  return cache.get(key);
}

async function applyRow(client, spec, row, cache) {
  const t = spec.table;
  const names = ['uuid'];
  const values = [row.uuid];
  const params = ['$1'];
  const add = (name, value, cast = '') => {
    names.push(name);
    values.push(value);
    params.push(`$${values.length}${cast}`);
  };
  for (const c of spec.cols) add(c, row[c] === undefined ? null : row[c]);
  for (const c of spec.ts) add(c, row[c] || null, '::timestamp');
  for (const c of spec.dates) add(c, row[c], '::date');
  for (const fk of spec.fks) {
    const id = await resolveFk(client, cache, fk, row[fk.as]);
    if (id === undefined || (id === null && fk.required)) return { reason: 'missing-parent' };
    add(fk.col, id);
  }

  if (t === 'submissions') {
    const { rows: dup } = await client.query(
      `SELECT uuid FROM submissions
       WHERE outlet_id = $1 AND section = $2 AND shift_date = $3::date AND uuid <> $4`,
      [values[names.indexOf('outlet_id')], row.section, row.shift_date, row.uuid]
    );
    if (dup.length) return { reason: 'duplicate' };
  }
  if (t === 'attachments') {
    add('storage', 'db');
    add('data', row.data ? Buffer.from(row.data, 'base64') : null);
  }

  const updates = names
    .filter((n) => n !== 'uuid' && n !== 'storage' && n !== 'data')
    .map((n) => `${n} = EXCLUDED.${n}`);
  if (t === 'attachments') updates.push(`data = COALESCE(EXCLUDED.data, ${t}.data)`);
  const { rows } = await client.query(
    `INSERT INTO ${t} (${names.join(', ')}) VALUES (${params.join(', ')})
     ON CONFLICT (uuid) DO UPDATE SET ${updates.join(', ')}
     RETURNING id, (xmax = 0) AS inserted`,
    values
  );
  cache.set(`${t}:${row.uuid}`, rows[0].id);
  return { inserted: rows[0].inserted };
}

router.post('/push', requireDevice, wrap(async (req, res) => {
  const body = req.body || {};
  const incoming = body.rows || {};
  const deleted = Array.isArray(body.deleted) ? body.deleted : [];
  const conflicts = [];
  const newSubmissions = [];
  let applied = 0;

  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const cache = new Map();
    // Each row in its own savepoint: one bad row is reported, the rest still land.
    const attempt = async (fn, tbl, uuid) => {
      await client.query('SAVEPOINT r');
      try {
        const out = await fn();
        await client.query('RELEASE SAVEPOINT r');
        return out;
      } catch (e) {
        await client.query('ROLLBACK TO SAVEPOINT r');
        conflicts.push({ tbl, uuid, reason: 'error', message: e.message });
        return null;
      }
    };

    for (const spec of SPEC) {
      for (const row of incoming[spec.table] || []) {
        if (!row || !row.uuid) continue;
        const out = await attempt(() => applyRow(client, spec, row, cache), spec.table, row.uuid);
        if (!out) continue;
        if (out.reason) conflicts.push({ tbl: spec.table, uuid: row.uuid, reason: out.reason });
        else {
          applied++;
          if (spec.table === 'submissions' && out.inserted) {
            newSubmissions.push({ outletUuid: row.outlet_uuid, shiftDate: row.shift_date });
          }
        }
      }
    }
    for (const s of incoming.app_settings || []) {
      if (!s || typeof s.key !== 'string') continue;
      await client.query(
        `INSERT INTO app_settings (key, value) VALUES ($1, $2)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
        [s.key, String(s.value)]
      );
      applied++;
    }
    // Deletions children-first; a store that still has history here is kept.
    const order = SPEC.map((s) => s.table).reverse();
    deleted.sort((a, b) => order.indexOf(a.tbl) - order.indexOf(b.tbl));
    for (const d of deleted) {
      if (!BY_TABLE[d.tbl] || !d.uuid) continue;
      const ok = await attempt(() => client.query(`DELETE FROM ${d.tbl} WHERE uuid = $1`, [d.uuid]), d.tbl, d.uuid);
      if (ok) applied++;
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }

  // Same as a website submission: email the day's report once a store has all
  // three checklists in. Never let email trouble affect the sync.
  for (const s of newSubmissions) {
    const { rows } = await getPool().query('SELECT id FROM outlets WHERE uuid = $1', [s.outletUuid]);
    if (rows[0]) {
      notifyIfDayComplete(rows[0].id, s.shiftDate).catch((e) => console.error('[reportNotifier] failed:', e.message));
    }
  }

  res.json({ applied, conflicts });
}));

// --- photos (fetched on demand by the phone) ------------------------------------

router.get('/photo/:uuid', requireDevice, wrap(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.uuid)) return res.status(404).json({ error: 'Not found' });
  const { rows } = await getPool().query('SELECT id FROM attachments WHERE uuid = $1', [req.params.uuid]);
  const att = rows[0] && (await getAttachment(rows[0].id));
  if (!att) return res.status(404).json({ error: 'Not found' });
  res.set('Content-Type', att.mimeType);
  res.set('Cache-Control', 'private, max-age=86400');
  res.send(att.data);
}));

module.exports = router;
