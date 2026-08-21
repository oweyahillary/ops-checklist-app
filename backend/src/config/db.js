/**
 * config/db.js
 *
 * Shared PostgreSQL connection pool used by every model in the app.
 *
 * Function: getPool()
 *   Params:  none
 *   Returns: pg.Pool instance (singleton — created once, reused on every call)
 *   Purpose: Reads connection settings from the environment. In the cloud,
 *            managed Postgres usually gives a single DATABASE_URL (with SSL);
 *            locally we use the individual DB_HOST/PORT/NAME/USER/PASSWORD vars
 *            (kept in /nocommit/.env). Never hardcode credentials here.
 */

const { Pool, types } = require('pg');

// Return SQL DATE (type oid 1082) as a plain 'YYYY-MM-DD' string instead of a
// JS Date. node-postgres otherwise parses DATE at the server's local midnight,
// which JSON-serializes to UTC and can shift shift_date by a day in non-UTC
// timezones. Keeping it a string makes what you submit read back identically.
types.setTypeParser(1082, (value) => value);

let pool = null;

function poolConfig() {
  const base = { max: 10, idleTimeoutMillis: 30000 };
  // Cloud hosts (Railway/Render/Fly/Neon/Supabase…) provide DATABASE_URL.
  if (process.env.DATABASE_URL) {
    const local = /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL);
    return {
      ...base,
      connectionString: process.env.DATABASE_URL,
      // Managed Postgres requires SSL; local doesn't.
      ssl: local ? false : { rejectUnauthorized: false },
    };
  }
  return {
    ...base,
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 5432,
    database: process.env.DB_NAME || 'ops_checklist',
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
  };
}

function getPool() {
  if (!pool) {
    pool = new Pool(poolConfig());

    // An error on an *idle* pooled client (DB restart, network blip, laptop
    // sleep) is emitted on the pool itself. Without a listener, Node treats
    // it as an unhandled 'error' event and crashes the whole process. Log it
    // instead — pg discards the bad client and makes a fresh one on the next
    // query, so the API stays up through transient DB hiccups.
    pool.on('error', (err) => {
      console.error('Unexpected error on idle PostgreSQL client:', err.message);
    });
  }
  return pool;
}

module.exports = { getPool };
