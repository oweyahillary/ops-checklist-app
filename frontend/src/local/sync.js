/**
 * local/sync.js — keeps this phone's database in step with the server.
 *
 * The phone always works from its own database (offline-first). When it's
 * linked to a server (automatically on first launch — autoLink(), using the
 * enrolment key built into the app — or by an admin's PIN from the Sync tab),
 * this engine:
 *   push — sends rows changed on the phone (dirty_seq set, see db.js v3) plus
 *          local deletions, then marks them clean;
 *   pull — fetches everything changed on the server since the last pull
 *          (other phones, the website) and applies it.
 * It runs on start, every few minutes, when the app comes back to the
 * foreground or the network returns, and shortly after any local change.
 *
 * Rows are matched by uuid; the table list is docs/sync-spec.json, shared with
 * backend/src/routes/sync.js. Timestamps travel as UTC; this phone stores its
 * own local time (db.js sets the session time zone), so they're converted in SQL.
 *
 * Conflicts: a phone change the server hasn't seen yet is never overwritten by
 * a pull — it's pushed next time instead (last write to reach the server wins).
 * A checklist already submitted by another device for the same store, section
 * and day is dropped here in favour of the server's copy (and reported).
 */

import spec from '../../../docs/sync-spec.json';
import { getPool, withSyncTx } from './db.js';
import { readPhoto, savePhoto, deleteAllPhotos, bytesToBase64 } from './photos.js';
import { SYNC_SERVER_URL, SYNC_ENROLL_KEY } from '../config';

const SPEC = spec.tables;
const TABLES = SPEC.map((s) => s.table);
const TS_FORMAT = `'YYYY-MM-DD"T"HH24:MI:SS.US'`;
const META = { url: 'sync_server_url', token: 'sync_device_token', cursor: 'sync_pull_cursor', last: 'sync_last_ok' };
const AUTO_EVERY_MS = 3 * 60 * 1000;
const PHOTO_BATCH = 4;
const TIMEOUT_MS = 90000; // a sleeping free-tier server can take ~a minute to wake

// --- state + events --------------------------------------------------------------

const state = { running: false, history: false, lastError: null, lastResult: null };
const emit = () => window.dispatchEvent(new CustomEvent('ops-sync', { detail: { ...state } }));

/** onSyncChange(fn) -> unsubscribe. fn gets { running, history, lastError, lastResult }. */
export function onSyncChange(fn) {
  const h = (e) => fn(e.detail);
  window.addEventListener('ops-sync', h);
  return () => window.removeEventListener('ops-sync', h);
}

// --- local_meta ----------------------------------------------------------------

async function readMeta() {
  const { rows } = await getPool().query(`SELECT key, value FROM local_meta WHERE key LIKE 'sync_%'`);
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

async function setMeta(client, key, value) {
  if (value == null) await client.query('DELETE FROM local_meta WHERE key = $1', [key]);
  else {
    await client.query(
      `INSERT INTO local_meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [key, String(value)]
    );
  }
}

// --- HTTP -----------------------------------------------------------------------

export function normalizeServerUrl(input) {
  let u = String(input || '').trim().replace(/\/+$/, '').replace(/\/api$/, '');
  if (u && !/^https?:\/\//i.test(u)) u = `https://${u}`;
  return u;
}

async function http(base, path, { method = 'GET', token, body, raw } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(`${base}/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
  } catch (e) {
    const err = new Error(e.name === 'AbortError' ? 'The server took too long to answer.' : 'No connection to the server.');
    err.offline = true;
    throw err;
  } finally {
    clearTimeout(timer);
  }
  if (raw && res.ok) return new Uint8Array(await res.arrayBuffer());
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error((data && data.error) || `Server error (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// --- SQL builders -----------------------------------------------------------------

/** Local wall-clock TIMESTAMP -> UTC text, and back. */
const toUtc = (expr) => `to_char((${expr} AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'UTC', ${TS_FORMAT})`;
const fromUtc = (param) => `((${param}::timestamp AT TIME ZONE 'UTC') AT TIME ZONE current_setting('TimeZone'))`;

function dirtySelect(s) {
  const fields = ['t.uuid', 't.dirty_seq', ...s.cols.map((c) => `t.${c}`)];
  for (const c of s.ts) fields.push(`${toUtc(`t.${c}`)} AS ${c}`);
  for (const c of s.dates) fields.push(`t.${c}::text AS ${c}`);
  const joins = s.fks.map((fk, i) => {
    fields.push(`p${i}.uuid AS ${fk.as}`);
    return `LEFT JOIN ${fk.ref} p${i} ON p${i}.id = t.${fk.col}`;
  });
  if (s.table === 'attachments') fields.push('t.storage', 't.object_key', 't.data');
  // Photos still on an unfinished form aren't sent until they're part of a checklist.
  const extra = s.table === 'attachments' ? 'AND t.submission_answer_id IS NOT NULL' : '';
  return `SELECT ${fields.join(', ')} FROM ${s.table} t ${joins.join(' ')}
          WHERE t.dirty_seq IS NOT NULL ${extra} ORDER BY t.id`;
}

async function markClean(client, table, rows) {
  if (!rows.length) return;
  if (table === 'app_settings') {
    await client.query(
      `UPDATE app_settings a SET dirty_seq = NULL FROM unnest($1::text[], $2::bigint[]) AS x(k, d)
       WHERE a.key = x.k AND a.dirty_seq = x.d`,
      [rows.map((r) => r.key), rows.map((r) => r.dirty_seq)]
    );
    return;
  }
  await client.query(
    `UPDATE ${table} t SET dirty_seq = NULL FROM unnest($1::uuid[], $2::bigint[]) AS x(u, d)
     WHERE t.uuid = x.u AND t.dirty_seq = x.d`,
    [rows.map((r) => r.uuid), rows.map((r) => r.dirty_seq)]
  );
}

// --- push -------------------------------------------------------------------------

const wire = (row) => {
  const { dirty_seq, storage, object_key, data, ...rest } = row; // eslint-disable-line no-unused-vars
  return rest;
};

async function push(base, token, result) {
  const pool = getPool();
  const rows = {};
  for (const s of SPEC) {
    if (s.table === 'attachments') continue;
    rows[s.table] = (await pool.query(dirtySelect(s))).rows;
  }
  rows.app_settings = (await pool.query('SELECT key, value, dirty_seq FROM app_settings WHERE dirty_seq IS NOT NULL')).rows;
  const deleted = (await pool.query('SELECT id, tbl, uuid FROM sync_outbox_deleted ORDER BY id')).rows;

  const count = Object.values(rows).reduce((n, r) => n + r.length, 0) + deleted.length;
  if (count) {
    const body = { rows: {}, deleted: deleted.map(({ tbl, uuid }) => ({ tbl, uuid })) };
    for (const [t, list] of Object.entries(rows)) body.rows[t] = list.map(wire);
    const res = await http(base, '/sync/push', { method: 'POST', token, body });
    await applyPushResult(res.conflicts, rows, deleted, result);
  }

  // Photos go a few at a time (they're the big part).
  const att = SPEC.find((s) => s.table === 'attachments');
  const photos = (await pool.query(dirtySelect(att))).rows;
  for (let i = 0; i < photos.length; i += PHOTO_BATCH) {
    const batch = photos.slice(i, i + PHOTO_BATCH);
    const out = [];
    for (const p of batch) {
      let bytes = null;
      try {
        if (p.storage === 'file') bytes = await readPhoto(p.object_key);
        else if (p.data) bytes = p.data;
      } catch {
        /* file missing — send the record without bytes */
      }
      out.push({ ...wire(p), data: bytes ? bytesToBase64(bytes) : null });
    }
    const res = await http(base, '/sync/push', { method: 'POST', token, body: { rows: { attachments: out } } });
    await applyPushResult(res.conflicts, { attachments: batch }, [], result);
  }
}

async function applyPushResult(conflicts, sentRows, sentDeletes, result) {
  const rejected = new Set(conflicts.map((c) => `${c.tbl}:${c.uuid}`));
  await withSyncTx(async (client) => {
    for (const [table, list] of Object.entries(sentRows)) {
      const ok = table === 'app_settings' ? list : list.filter((r) => !rejected.has(`${table}:${r.uuid}`));
      await markClean(client, table, ok);
      result.pushed += ok.length;
    }
    for (const c of conflicts) {
      if (c.reason === 'duplicate' && c.tbl === 'submissions') {
        // Another device submitted this checklist first: keep the server's copy
        // (its answers/photos, rejected with it, go too via ON DELETE CASCADE).
        await client.query('DELETE FROM submissions WHERE uuid = $1', [c.uuid]);
        result.duplicates++;
      }
    }
    for (const c of conflicts) {
      if (c.reason === 'duplicate' || !TABLES.includes(c.tbl) || sentDeletes.some((d) => d.uuid === c.uuid)) continue;
      const { rows } = await client.query(`SELECT 1 FROM ${c.tbl} WHERE uuid = $1`, [c.uuid]);
      if (rows.length) {
        result.failed++; // stays dirty; retried on the next sync
        console.warn(`[sync] server refused ${c.tbl} ${c.uuid}: ${c.reason} ${c.message || ''}`);
      }
    }
    if (sentDeletes.length) {
      await client.query('DELETE FROM sync_outbox_deleted WHERE id = ANY($1::int[])', [sentDeletes.map((d) => d.id)]);
      // A delete the server refused (e.g. that store has history there): pull
      // everything again so the row comes back here.
      if (sentDeletes.some((d) => rejected.has(`${d.tbl}:${d.uuid}`))) await setMeta(client, META.cursor, 0);
    }
  });
}

// --- pull -------------------------------------------------------------------------

async function upsertPulled(client, s, row, ids) {
  const names = ['uuid'];
  const values = [row.uuid];
  const params = ['$1'];
  const add = (name, value, wrapParam = (p) => p) => {
    names.push(name);
    values.push(value);
    params.push(wrapParam(`$${values.length}`));
  };
  for (const c of s.cols) add(c, row[c] === undefined ? null : row[c]);
  for (const c of s.ts) add(c, row[c] || null, fromUtc);
  for (const c of s.dates) add(c, row[c], (p) => `${p}::date`);
  for (const fk of s.fks) {
    const uuid = row[fk.as];
    let id = null;
    if (uuid != null) {
      const key = `${fk.ref}:${uuid}`;
      if (!ids.has(key)) {
        const { rows } = await client.query(`SELECT id FROM ${fk.ref} WHERE uuid = $1`, [uuid]);
        if (rows[0]) ids.set(key, rows[0].id);
      }
      id = ids.get(key);
      if (id === undefined) return false; // parent not here yet — retry later
    } else if (fk.required) return true; // malformed; skip
    add(fk.col, id);
  }

  if (s.table === 'submissions') {
    // The server's checklist wins over a different local one for the same slot.
    await client.query(
      `DELETE FROM submissions WHERE outlet_id = $1 AND section = $2 AND shift_date = $3::date AND uuid <> $4`,
      [values[names.indexOf('outlet_id')], row.section, row.shift_date, row.uuid]
    );
  }
  if (s.table === 'attachments') add('storage', 'remote'); // bytes fetched on first view

  const updates = names.filter((n) => n !== 'uuid' && n !== 'storage').map((n) => `${n} = EXCLUDED.${n}`);
  const { rows } = await client.query(
    `INSERT INTO ${s.table} AS t (${names.join(', ')}) VALUES (${params.join(', ')})
     ON CONFLICT (uuid) DO UPDATE SET ${updates.join(', ')} WHERE t.dirty_seq IS NULL
     RETURNING id`,
    values
  );
  if (rows[0]) ids.set(`${s.table}:${row.uuid}`, rows[0].id);
  return true;
}

/** Column -> SQL type, per table (read once from the local schema). */
const colTypes = new Map();
async function typesOf(client, table) {
  if (!colTypes.has(table)) {
    const { rows } = await client.query(
      `SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`,
      [table]
    );
    colTypes.set(table, Object.fromEntries(rows.map((r) => [r.column_name, r.data_type])));
  }
  return colTypes.get(table);
}

/**
 * bulkUpsert(client, s, rows) -> rows not applied (their parent isn't here yet)
 * One INSERT … SELECT per table for a whole page of pulled rows: a first sync
 * of a few hundred checklists takes a second instead of minutes on a phone.
 * Throws on a bad row — the caller then falls back to row-by-row.
 */
async function bulkUpsert(client, s, rows) {
  const types = await typesOf(client, s.table);
  const val = (c) => `(e->>'${c}')::${types[c]}`;
  const names = ['uuid'];
  const exprs = [`(e->>'uuid')::uuid`];
  for (const c of s.cols) names.push(c), exprs.push(val(c));
  for (const c of s.ts) names.push(c), exprs.push(fromUtc(`(e->>'${c}')`));
  for (const c of s.dates) names.push(c), exprs.push(`(e->>'${c}')::date`);
  const joins = [];
  const where = [];
  s.fks.forEach((fk, i) => {
    names.push(fk.col);
    exprs.push(`p${i}.id`);
    joins.push(`LEFT JOIN ${fk.ref} p${i} ON p${i}.uuid = (e->>'${fk.as}')::uuid`);
    // A parent that's named but not here yet → hold the row back (deferred).
    where.push(fk.required ? `p${i}.id IS NOT NULL` : `(e->>'${fk.as}' IS NULL OR p${i}.id IS NOT NULL)`);
  });
  if (s.table === 'attachments') names.push('storage'), exprs.push(`'remote'`); // bytes fetched on first view
  const from = `FROM jsonb_array_elements($1::jsonb) e ${joins.join(' ')} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`;
  const json = JSON.stringify(rows);

  if (s.table === 'submissions') {
    // The server's checklist wins over a different local one for the same slot.
    await client.query(
      `DELETE FROM submissions x USING (SELECT ${exprs.join(', ')} ${from}) AS n(${names.join(', ')})
       WHERE x.outlet_id = n.outlet_id AND x.section = n.section AND x.shift_date = n.shift_date AND x.uuid <> n.uuid`,
      [json]
    );
  }
  const updates = names.filter((n) => n !== 'uuid' && n !== 'storage').map((n) => `${n} = EXCLUDED.${n}`);
  await client.query(
    `INSERT INTO ${s.table} AS t (${names.join(', ')}) SELECT ${exprs.join(', ')} ${from}
     ON CONFLICT (uuid) DO UPDATE SET ${updates.join(', ')} WHERE t.dirty_seq IS NULL`,
    [json]
  );
  const { rows: missing } = await client.query(
    `SELECT u::text AS uuid FROM unnest($1::uuid[]) u WHERE NOT EXISTS (SELECT 1 FROM ${s.table} WHERE uuid = u)`,
    [rows.map((r) => r.uuid)]
  );
  const held = new Set(missing.map((m) => m.uuid));
  return rows.filter((r) => held.has(r.uuid));
}

async function applyPulled(client, data, deferred, ids, result) {
  for (const s of SPEC) {
    const list = data.rows[s.table] || [];
    if (!list.length) continue;
    await client.query('SAVEPOINT bulk');
    try {
      const held = await bulkUpsert(client, s, list);
      await client.query('RELEASE SAVEPOINT bulk');
      result.pulled += list.length - held.length;
      for (const row of held) deferred.push([s, row]);
      continue;
    } catch (e) {
      await client.query('ROLLBACK TO SAVEPOINT bulk');
      console.warn(`[sync] bulk ${s.table} failed, going row by row:`, e.message);
    }
    for (const row of list) {
      await client.query('SAVEPOINT r');
      try {
        if (await upsertPulled(client, s, row, ids)) result.pulled++;
        else deferred.push([s, row]);
        await client.query('RELEASE SAVEPOINT r');
      } catch (e) {
        await client.query('ROLLBACK TO SAVEPOINT r');
        console.warn(`[sync] skipped ${s.table} ${row.uuid}:`, e.message);
        result.failed++;
      }
    }
  }
  for (const st of data.rows.app_settings || []) {
    await client.query(
      `INSERT INTO app_settings AS a (key, value) VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value WHERE a.dirty_seq IS NULL`,
      [st.key, st.value]
    );
    result.pulled++;
  }
  if ((data.deleted || []).length > 0) await applyDeletes(client, data.deleted);
}

async function applyDeletes(client, deleted) {
  for (const d of deleted) {
    if (!TABLES.includes(d.tbl)) continue;
    await client.query('SAVEPOINT r');
    try {
      await client.query(`DELETE FROM ${d.tbl} WHERE uuid = $1`, [d.uuid]);
      await client.query('RELEASE SAVEPOINT r');
    } catch {
      await client.query('ROLLBACK TO SAVEPOINT r');
    }
  }
}

async function pull(base, token, result) {
  const deferred = [];
  for (;;) {
    const { [META.cursor]: cur } = await readMeta();
    const data = await http(base, `/sync/pull?since=${Number(cur) || 0}`, { token });
    await withSyncTx(async (client) => {
      await applyPulled(client, data, deferred, new Map(), result);
      await setMeta(client, META.cursor, data.cursor);
    });
    if (!data.more) break;
  }
  if (deferred.length) {
    // Children that arrived before their parent (a later page) — try once more.
    await withSyncTx(async (client) => {
      for (const s of SPEC) {
        const rows = deferred.filter(([t]) => t === s).map(([, r]) => r);
        if (!rows.length) continue;
        const held = await bulkUpsert(client, s, rows);
        result.pulled += rows.length - held.length;
        result.failed += held.length;
      }
    });
  }
}

// --- public API -------------------------------------------------------------------

/** getSyncStatus() -> { linked, serverUrl, lastSyncAt, pending, running, lastError, lastResult } */
export async function getSyncStatus() {
  const meta = await readMeta();
  const counts = await Promise.all([
    ...TABLES.map((t) =>
      getPool().query(
        `SELECT count(*)::int AS n FROM ${t} WHERE dirty_seq IS NOT NULL${t === 'attachments' ? ' AND submission_answer_id IS NOT NULL' : ''}`
      )
    ),
    getPool().query('SELECT count(*)::int AS n FROM app_settings WHERE dirty_seq IS NOT NULL'),
    getPool().query('SELECT count(*)::int AS n FROM sync_outbox_deleted'),
  ]);
  return {
    linked: !!meta[META.token],
    serverUrl: meta[META.url] || null,
    lastSyncAt: meta[META.last] || null,
    pending: counts.reduce((n, r) => n + r.rows[0].n, 0),
    ...state,
  };
}

let inFlight = null;
let queued = null;

/**
 * syncNow() -> Promise<result|null> — push then pull (null = failed, see
 * lastError). One run at a time: called mid-run, it waits for that run and
 * then does one more, so the caller's latest changes are always included.
 */
export function syncNow() {
  if (inFlight) {
    if (!queued) {
      queued = inFlight.then(() => {
        queued = null;
        return syncNow();
      });
    }
    return queued;
  }
  inFlight = runOnce().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

function runOnce() {
  return (async () => {
    const meta = await readMeta();
    const base = meta[META.url];
    const token = meta[META.token];
    if (!base || !token) return null;
    state.running = true;
    emit();
    const result = { pushed: 0, pulled: 0, duplicates: 0, failed: 0 };
    try {
      await push(base, token, result);
      await pull(base, token, result);
      await withSyncTx((client) => setMeta(client, META.last, new Date().toISOString()));
      state.lastError = null;
      state.lastResult = result;
      return result;
    } catch (e) {
      state.lastError = e.status === 401 ? 'This phone’s link to the server is no longer valid. Disconnect and connect again.' : e.message;
      return null;
    } finally {
      state.running = false;
      emit();
    }
  })();
}

let debounce = null;
/** scheduleSync() — sync shortly after a local change (debounced). */
export function scheduleSync(delay = 1500) {
  clearTimeout(debounce);
  debounce = setTimeout(() => {
    readMeta().then((m) => m[META.token] && syncNow()).catch(() => {});
  }, delay);
}

let started = false;
/** startAutoSync() — on start, every few minutes, on resume and when back online. */
export async function startAutoSync() {
  if (started) return;
  started = true;
  scheduleSync(500);
  setInterval(() => scheduleSync(0), AUTO_EVERY_MS);
  window.addEventListener('online', () => scheduleSync(0));
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (Capacitor.isNativePlatform()) {
      const { App } = await import('@capacitor/app');
      App.addListener('resume', () => scheduleSync(0));
    }
  } catch {
    /* web build */
  }
}

/**
 * linkDevice({ serverUrl, pin, deviceName }) — connect this phone to a server
 * with an admin's PIN. REPLACES everything on this phone with the server's
 * data. The caller should reload the app afterwards (user ids change).
 */
export async function linkDevice({ serverUrl, pin, deviceName = 'Android phone' }) {
  const base = normalizeServerUrl(serverUrl);
  if (!base) throw new Error('Enter the server address');
  let login;
  try {
    login = await http(base, '/auth/login', { method: 'POST', body: { pin: String(pin) } });
  } catch (e) {
    if (e.status === 401) throw new Error('That PIN isn’t an account on the server');
    throw e;
  }
  if (login.user.role !== 'admin') throw new Error('Use an admin’s PIN to connect a phone');
  const { deviceToken } = await http(base, '/sync/register', {
    method: 'POST',
    token: login.token,
    body: { deviceName },
  });
  const result = await linkWithToken(base, deviceToken);
  return { ...result, adminName: login.user.name };
}

/**
 * autoLink() — first launch: link to the built-in server with the app's
 * enrolment key (no PIN) and download everything. Throws if the server can't
 * be reached (the caller then offers a standalone setup).
 */
export async function autoLink({ deviceName = 'Android phone' } = {}) {
  if (!SYNC_ENROLL_KEY) throw new Error('This build has no server link.');
  const base = normalizeServerUrl(SYNC_SERVER_URL);
  const { deviceToken } = await http(base, '/sync/enroll', {
    method: 'POST',
    body: { key: SYNC_ENROLL_KEY, deviceName },
  });
  return linkWithToken(base, deviceToken);
}

/** Replace this phone's data with the server's. On failure the phone is left unlinked and empty-handed rather than half-filled. */
async function linkWithToken(base, deviceToken) {
  await withSyncTx(async (client) => {
    await client.query(`TRUNCATE ${TABLES.join(', ')}, app_settings, sync_outbox_deleted RESTART IDENTITY CASCADE`);
    await setMeta(client, META.url, base);
    await setMeta(client, META.token, deviceToken);
    await setMeta(client, META.cursor, 0);
    await setMeta(client, META.last, null);
  });
  await deleteAllPhotos();
  try {
    localStorage.removeItem('ops_recent_logins'); // user ids are renumbered
  } catch {
    /* ignore */
  }

  const result = { pushed: 0, pulled: 0, duplicates: 0, failed: 0 };
  let core = false;
  try {
    // Stores, staff and checklists first, so people can log in straight away;
    // the history follows in the background (historyDownload below).
    const first = await http(base, '/sync/pull?core=1', { token: deviceToken });
    core = !!first.core;
    if (core) await withSyncTx((client) => applyPulled(client, first, [], new Map(), result));
    else await pull(base, deviceToken, result); // a server without ?core=1: everything now
  } catch (e) {
    await withSyncTx(async (client) => {
      await client.query(`TRUNCATE ${TABLES.join(', ')}, app_settings, sync_outbox_deleted RESTART IDENTITY CASCADE`);
      for (const k of Object.values(META)) await setMeta(client, k, null);
    });
    throw e;
  }
  if (core) {
    historyDownload();
  } else {
    await withSyncTx((client) => setMeta(client, META.last, new Date().toISOString()));
  }
  state.lastError = null;
  state.lastResult = result;
  emit();
  return result;
}

/**
 * The rest of a new phone's data (past checklists, answers, photo records),
 * pulled by an ordinary sync from cursor 0. state.history is true meanwhile so
 * the app can say so; if it's interrupted, the next sync carries on.
 */
function historyDownload() {
  state.history = true;
  emit();
  syncNow().finally(() => {
    state.history = false;
    emit();
  });
}

/** unlinkDevice() — stop syncing. The data on this phone stays. */
export async function unlinkDevice() {
  await withSyncTx(async (client) => {
    for (const k of Object.values(META)) await setMeta(client, k, null);
  });
  state.lastError = null;
  state.lastResult = null;
  emit();
}

/**
 * fetchRemotePhoto(uuid) -> Uint8Array | null — a photo taken on another
 * device: download once, then keep it as a file on this phone.
 */
export async function fetchRemotePhoto(uuid) {
  const meta = await readMeta();
  if (!meta[META.url] || !meta[META.token]) return null;
  let bytes;
  try {
    bytes = await http(meta[META.url], `/sync/photo/${uuid}`, { token: meta[META.token], raw: true });
  } catch {
    return null; // offline: show it next time
  }
  const { key } = await savePhoto(new Blob([bytes]));
  await withSyncTx((client) =>
    client.query(`UPDATE attachments SET storage = 'file', object_key = $2 WHERE uuid = $1`, [uuid, key])
  );
  return bytes;
}
