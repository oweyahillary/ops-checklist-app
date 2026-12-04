/**
 * local/db.js — the on-device database (Android app / local mode).
 *
 * Runs real PostgreSQL in the app via PGlite (Postgres compiled to WASM),
 * persisted to the WebView's IndexedDB. Because it's genuine Postgres, the
 * local models reuse the backend's SQL verbatim — and the data has exactly the
 * same shape as the server schema (docs/schema.sql), which is what makes a
 * later sync to Azure Database for PostgreSQL a straight copy.
 *
 * getPool() returns a tiny `pg.Pool`-compatible shim ({ query, connect }) so
 * the ported models read like the backend ones. PGlite is a single connection,
 * so connect() takes an exclusive lock: queries outside a transaction wait for
 * it, and nothing can interleave between BEGIN and COMMIT.
 *
 * Schema versions (LOCAL_MIGRATIONS) are tracked in local_meta. Version 1 is
 * the server schema + seed checklist; later versions add sync bookkeeping.
 */

import { PGlite } from '@electric-sql/pglite';
import serverSchema from '../../../docs/schema.sql?raw';
import seedChecklist from '../../../docs/seed_checklist_items.sql?raw';

const DB_URL = 'idb://ops-checklist';

/**
 * Ordered migrations. NEVER edit a shipped entry — append a new one.
 * v2 prepares every synced table for a future server sync (Azure):
 *   uuid      — a globally unique id generated on the device, so records from
 *               many phones can be merged on the server without id clashes
 *               (the local SERIAL id stays the app's working key).
 *   synced_at — NULL until the row has been pushed to the server.
 */
const SYNC_TABLES = ['outlets', 'users', 'checklist_items', 'submissions', 'submission_answers', 'attachments'];
const LOCAL_MIGRATIONS = [
  { version: 1, sql: serverSchema + '\n' + seedChecklist },
  {
    version: 2,
    sql: SYNC_TABLES.map(
      (t) => `ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS uuid UUID NOT NULL DEFAULT gen_random_uuid();
              ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS synced_at TIMESTAMP;
              CREATE UNIQUE INDEX IF NOT EXISTS ${t}_uuid_key ON ${t}(uuid);`
    ).join('\n'),
  },
  // v3: change tracking for the server sync (local/sync.js).
  //   dirty_seq — set from local_change_seq on every local insert/update; NULL
  //               once the server has that version. The sync engine marks a
  //               row clean only if dirty_seq hasn't moved since it was sent.
  //   sync_outbox_deleted — local hard deletes waiting to be sent.
  // Changes the sync engine itself applies run with `SET LOCAL ops.syncing =
  // 'on'`, so they don't count as local edits.
  {
    version: 3,
    sql:
      `CREATE SEQUENCE IF NOT EXISTS local_change_seq;
       CREATE TABLE IF NOT EXISTS sync_outbox_deleted (id SERIAL PRIMARY KEY, tbl TEXT NOT NULL, uuid UUID NOT NULL);
       CREATE OR REPLACE FUNCTION local_mark_dirty() RETURNS trigger AS $fn$
       BEGIN
         IF coalesce(current_setting('ops.syncing', true), '') = 'on' THEN
           NEW.dirty_seq := NULL;
         ELSE
           NEW.dirty_seq := nextval('local_change_seq');
         END IF;
         RETURN NEW;
       END $fn$ LANGUAGE plpgsql;
       CREATE OR REPLACE FUNCTION local_record_delete() RETURNS trigger AS $fn$
       BEGIN
         IF coalesce(current_setting('ops.syncing', true), '') <> 'on' THEN
           INSERT INTO sync_outbox_deleted (tbl, uuid) VALUES (TG_TABLE_NAME, OLD.uuid);
         END IF;
         RETURN OLD;
       END $fn$ LANGUAGE plpgsql;
       ALTER TABLE app_settings ADD COLUMN IF NOT EXISTS dirty_seq BIGINT DEFAULT nextval('local_change_seq');
       CREATE TRIGGER local_dirty BEFORE INSERT OR UPDATE ON app_settings FOR EACH ROW EXECUTE FUNCTION local_mark_dirty();\n` +
      SYNC_TABLES.map(
        (t) => `ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS dirty_seq BIGINT DEFAULT nextval('local_change_seq');
                CREATE TRIGGER local_dirty BEFORE INSERT OR UPDATE ON ${t} FOR EACH ROW EXECUTE FUNCTION local_mark_dirty();
                CREATE TRIGGER local_deleted AFTER DELETE ON ${t} FOR EACH ROW EXECUTE FUNCTION local_record_delete();`
      ).join('\n'),
  },
];

let dbPromise = null;

/** Keep SQL DATE as a plain 'YYYY-MM-DD' string (same as backend/config/db.js). */
const PARSERS = { 1082: (v) => v };

async function open(options = {}) {
  const db = await PGlite.create(DB_URL, { parsers: PARSERS, relaxedDurability: false, ...options });
  // Use the phone's timezone so CURRENT_DATE / "today" match the shop floor.
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) await db.exec(`SET TIME ZONE '${tz.replace(/'/g, '')}'`);
  } catch {
    /* unknown zone in this build — stay on UTC */
  }
  await migrate(db);
  return db;
}

async function migrate(db) {
  await db.exec('CREATE TABLE IF NOT EXISTS local_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  const { rows } = await db.query("SELECT value FROM local_meta WHERE key = 'schema_version'");
  let current = rows[0] ? Number(rows[0].value) : 0;
  for (const m of LOCAL_MIGRATIONS) {
    if (m.version <= current) continue;
    // Strip the seed's own BEGIN/COMMIT so the whole step is one transaction.
    const body = m.sql.replace(/^\s*(BEGIN|COMMIT);\s*$/gim, '');
    await db.transaction(async (tx) => {
      await tx.exec(body);
      await tx.query(
        `INSERT INTO local_meta (key, value) VALUES ('schema_version', $1)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
        [String(m.version)]
      );
    });
    current = m.version;
  }
}

/** getDb() -> Promise<PGlite> (opened + migrated once). */
export function getDb() {
  if (!dbPromise) dbPromise = open();
  return dbPromise;
}

// --- pg.Pool-compatible shim -------------------------------------------------

let lock = Promise.resolve();

/** Run fn exclusively (no other pool.query can run until it settles). */
function exclusive(fn) {
  const run = lock.then(fn, fn);
  lock = run.catch(() => {});
  return run;
}

function normalize(result) {
  return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
}

const pool = {
  async query(sql, params = []) {
    const db = await getDb();
    return exclusive(async () => normalize(await db.query(sql, params)));
  },
  /** Exclusive client for a BEGIN/COMMIT block — always call release(). */
  async connect() {
    const db = await getDb();
    let release;
    const held = new Promise((r) => (release = r));
    let acquired;
    const ready = new Promise((r) => (acquired = r));
    exclusive(() => {
      acquired();
      return held;
    });
    await ready;
    return {
      query: async (sql, params = []) => normalize(await db.query(sql, params)),
      release: () => release(),
    };
  },
};

export function getPool() {
  return pool;
}

/**
 * withSyncTx(fn) — run fn(client) in one transaction flagged as the sync
 * engine's own writes (not local edits; see migration v3). Holds the database
 * exclusively, so never wait on the network inside fn.
 */
export async function withSyncTx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL ops.syncing = 'on'");
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// --- backup / restore ---------------------------------------------------------

/** exportDataDir() -> Promise<Blob> — a gzipped tarball of the whole database. */
export async function exportDataDir() {
  const db = await getDb();
  return exclusive(() => db.dumpDataDir('gzip'));
}

/**
 * replaceDataDir(blob) — wipe the on-device DB and load a backup tarball.
 * The app must reload afterwards (window.location.reload()).
 */
export async function replaceDataDir(blob) {
  const db = await getDb();
  await db.close();
  dbPromise = null;
  // PGlite keeps the data dir in an IndexedDB named after it (e.g.
  // "/pglite/ops-checklist"); find it by name rather than hardcoding the prefix.
  const name = DB_URL.replace('idb://', '');
  const all = (await indexedDB.databases()).map((d) => d.name).filter((n) => n && n.endsWith(name));
  for (const n of all) {
    await new Promise((resolve, reject) => {
      const req = indexedDB.deleteDatabase(n);
      req.onsuccess = resolve;
      req.onerror = () => reject(req.error);
      req.onblocked = resolve;
    });
  }
  const fresh = await PGlite.create(DB_URL, { parsers: PARSERS, loadDataDir: blob });
  await migrate(fresh); // a backup from an older app version gets upgraded
  await fresh.close();
}
