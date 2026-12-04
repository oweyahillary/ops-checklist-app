/**
 * scripts/migrate_db.js — copy the whole database from one Postgres to another
 * (Neon → Supabase), keeping every id, then verify row counts.
 *
 * Reads two connection strings from nocommit/.env (never pass them on the
 * command line — they'd land in shell history):
 *   SOURCE_DATABASE_URL   the old database (Neon)
 *   TARGET_DATABASE_URL   the new one (Supabase: use the "Session pooler"
 *                         connection string, port 5432 — the direct one is
 *                         IPv6-only and often unreachable)
 *
 * Usage (from backend/):
 *   node scripts/migrate_db.js            # dry run: counts + photo sizes only, writes nothing
 *   node scripts/migrate_db.js --apply    # create schema on target, copy, verify
 *
 * Safety:
 *   - The source is only ever read (SELECTs inside a READ ONLY transaction).
 *   - --apply refuses if the target already has rows in any app table.
 *   - The copy runs in one transaction on the target: all or nothing.
 *   - Photo bytes (attachments.data) are copied as-is; moving them to object
 *     storage is a separate step after this.
 */

require('dotenv').config({ path: require('path').join(__dirname, '../../nocommit/.env') });
const fs = require('fs');
const path = require('path');
const { Client, types } = require('pg');

// Copy dates/timestamps as their exact text. Parsing them into JS Dates would
// drop microseconds (and risk timezone shifts) on the way through.
for (const oid of [1082, 1114, 1184]) types.setTypeParser(oid, (v) => v);

// Parent tables before children (foreign-key order).
const TABLES = ['outlets', 'users', 'checklist_items', 'app_settings', 'submissions', 'submission_answers', 'attachments'];
const SERIAL_TABLES = TABLES.filter((t) => t !== 'app_settings');
const APPLY = process.argv.includes('--apply');

function client(url, label) {
  if (!url) {
    console.error(`Missing ${label} in nocommit/.env`);
    process.exit(1);
  }
  const local = /localhost|127\.0\.0\.1/.test(url);
  return new Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false } });
}

const host = (url) => {
  try {
    return new URL(url).host;
  } catch {
    return '(unparseable url)';
  }
};

async function counts(db) {
  const out = {};
  for (const t of TABLES) {
    const { rows } = await db.query(
      `SELECT to_regclass($1) IS NOT NULL AS present`, [`public.${t}`]
    );
    out[t] = rows[0].present ? Number((await db.query(`SELECT count(*) FROM ${t}`)).rows[0].count) : null;
  }
  return out;
}

async function main() {
  const src = client(process.env.SOURCE_DATABASE_URL, 'SOURCE_DATABASE_URL');
  const dst = client(process.env.TARGET_DATABASE_URL, 'TARGET_DATABASE_URL');
  await src.connect();
  await dst.connect();
  console.log(`Source: ${host(process.env.SOURCE_DATABASE_URL)}  (${(await src.query('SHOW server_version')).rows[0].server_version})`);
  console.log(`Target: ${host(process.env.TARGET_DATABASE_URL)}  (${(await dst.query('SHOW server_version')).rows[0].server_version})`);

  await src.query('BEGIN TRANSACTION READ ONLY');
  const srcCounts = await counts(src);
  const photoBytes = Number(
    (await src.query(`SELECT COALESCE(sum(octet_length(data)), 0) AS b FROM attachments`)).rows[0].b
  );
  const dbSize = (await src.query('SELECT pg_size_pretty(pg_database_size(current_database())) AS s')).rows[0].s;
  console.log('\nSource rows:', srcCounts);
  console.log(`Photos stored in the DB: ${(photoBytes / 1024 / 1024).toFixed(1)} MB · whole DB: ${dbSize}`);

  const dstCounts = await counts(dst);
  const nonEmpty = Object.entries(dstCounts).filter(([, n]) => n);
  console.log('Target rows:', dstCounts);

  if (!APPLY) {
    console.log('\nDry run only — nothing written. Re-run with --apply to copy.');
    await src.query('ROLLBACK');
    await src.end();
    await dst.end();
    return;
  }
  if (nonEmpty.length) {
    console.error(`\nRefusing: target already has data in ${nonEmpty.map(([t]) => t).join(', ')}.`);
    process.exit(1);
  }

  await dst.query('BEGIN');
  try {
    // Schema (idempotent on an empty database): base schema + migrations.
    if (Object.values(dstCounts).every((n) => n === null)) {
      await dst.query(fs.readFileSync(path.join(__dirname, '../../docs/schema.sql'), 'utf8'));
      console.log('\nCreated schema on target.');
    }
    for (const f of fs.readdirSync(path.join(__dirname, '../../docs/migrations')).sort()) {
      await dst.query(fs.readFileSync(path.join(__dirname, '../../docs/migrations', f), 'utf8'));
    }

    for (const t of TABLES) {
      const { rows, fields } = await src.query(`SELECT * FROM ${t}`);
      const dstCols = new Set(
        (await dst.query(
          `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`, [t]
        )).rows.map((r) => r.column_name)
      );
      const cols = fields.map((f) => f.name).filter((c) => dstCols.has(c));
      const skipped = fields.map((f) => f.name).filter((c) => !dstCols.has(c));
      if (skipped.length) console.warn(`  ${t}: source-only columns not copied: ${skipped.join(', ')}`);
      for (const row of rows) {
        const vals = cols.map((c) => row[c]);
        await dst.query(
          `INSERT INTO ${t} (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
          vals
        );
      }
      console.log(`  copied ${t}: ${rows.length}`);
    }
    // Keep SERIAL sequences ahead of the copied ids.
    for (const t of SERIAL_TABLES) {
      await dst.query(
        `SELECT setval(pg_get_serial_sequence($1, 'id'), COALESCE((SELECT max(id) FROM ${t}), 0) + 1, false)`,
        [t]
      );
    }
    await dst.query('COMMIT');
  } catch (e) {
    await dst.query('ROLLBACK');
    console.error('\nCopy failed — target rolled back, nothing written:', e.message);
    process.exit(1);
  }

  const after = await counts(dst);
  const mismatch = TABLES.filter((t) => after[t] !== srcCounts[t]);
  console.log('\nTarget rows now:', after);
  console.log(mismatch.length ? `MISMATCH in ${mismatch.join(', ')}` : 'VERIFIED: every table matches the source.');
  await src.query('ROLLBACK');
  await src.end();
  await dst.end();
  if (mismatch.length) process.exit(1);
}

main().catch((e) => {
  console.error('Failed:', e.message);
  process.exit(1);
});
