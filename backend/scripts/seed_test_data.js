/**
 * scripts/seed_test_data.js
 *
 * Seeds the two stores (outlets) and the TWO admin users (PIN-only login).
 * The PIN alone identifies the user, so each admin has a distinct PIN.
 *
 * Usage (from backend/):
 *   node scripts/seed_test_data.js
 *
 * Creates outlets only if none exist yet, so it's safe to re-run for users.
 * Change the PINs below to whatever the two admins should use.
 */

require('dotenv').config({ path: '../nocommit/.env' });

const { createOutlet } = require('../src/models/outlet');
const { createUser } = require('../src/models/user');
const { getPool } = require('../src/config/db');

const ADMIN_ONE_PIN = '1234';
const ADMIN_TWO_PIN = '5678';

async function seed() {
  const pool = getPool();

  const { rows: existing } = await pool.query('SELECT id, name FROM outlets ORDER BY id');
  let outlets = existing;
  if (existing.length === 0) {
    const a = await createOutlet('Westlands');
    const b = await createOutlet('CBD');
    outlets = [a, b];
  }

  // Admins have no home store (they act on any store they pick).
  const admin1 = await createUser({ outletId: null, name: 'Admin 1', role: 'admin', pin: ADMIN_ONE_PIN });
  const admin2 = await createUser({ outletId: null, name: 'Admin 2', role: 'admin', pin: ADMIN_TWO_PIN });

  console.log('Seeded:');
  console.log('  Stores:', outlets.map((o) => o.name).join(', '));
  console.log(`  ${admin1.name} — PIN ${ADMIN_ONE_PIN}`);
  console.log(`  ${admin2.name} — PIN ${ADMIN_TWO_PIN}`);
  process.exit(0);
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
