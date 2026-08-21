/**
 * scripts/seed_demo_inspections.js
 *
 * DEMO DATA ONLY — generates ~2 weeks of inspections across both stores so the
 * analytics dashboard has trends, a category heatmap, and a "worst offenders"
 * leaderboard to show. Realistic-ish patterns:
 *   - Westlands improves over the fortnight; CBD lags and wobbles
 *   - a few "chronic" items fail often (drives the leaderboard)
 *   - one weak category fails more (drives the heatmap)
 *   - a handful of flagged answers get a photo
 *
 * Usage (from backend/):  node scripts/seed_demo_inspections.js
 * Wipe it later:          node scripts/seed_demo_inspections.js --wipe
 *
 * Safe to re-run: existing (store, section, date) submissions are skipped.
 */

require('dotenv').config({ path: '../nocommit/.env' });
const { getPool } = require('../src/config/db');

const DAYS = 15; // ending "today" and going back
const END_DATE = '2026-08-19';

const CHRONIC = new Set([
  'drains and grease traps clean',
  'Cobwebs visible at lobby area',
  'fryer washed, Oil filter, and replacement done.',
  'mops clean not smelly',
  'no product runout observed during shift',
]);
const WEAK_CATEGORIES = new Set(['Lobby & customer area']);
const COMMENTS = [
  'Not up to standard — flagged for the shift lead.',
  'Needs follow-up before next service.',
  'Reported to maintenance.',
  'Corrected during the check.',
  'Recurring issue, escalated.',
];
// tiny valid JPEG so the "photos captured" metric isn't empty
const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRof' +
    'Hh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAAKAAoBAREA/8QAHwAA' +
    'AQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQR' +
    'BRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RF' +
    'RkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ip' +
    'qrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEB' +
    'AAA/APz/AKKKKKKKKKKKKKKKKKKKKK//2Q==',
  'base64'
);

const SECTIONS = ['opening', 'shift', 'closing'];
const TIME = { opening: '07:35', shift: '13:10', closing: '22:15' };

function dateStr(daysAgo) {
  const d = new Date(END_DATE + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

function passProb(storeName, dayIdx, item) {
  // dayIdx: 0 = oldest, DAYS-1 = newest
  const t = dayIdx / (DAYS - 1);
  let base = storeName === 'Westlands' ? 0.86 + 0.1 * t : 0.81 + 0.03 * Math.sin(dayIdx * 1.1);
  if (CHRONIC.has(item.label)) base -= 0.45;
  if (WEAK_CATEGORIES.has(item.category)) base -= 0.1;
  return Math.max(0.25, Math.min(0.98, base));
}

async function wipe(pool) {
  const dates = Array.from({ length: DAYS }, (_, i) => dateStr(i)).filter((d) => d !== END_DATE || true);
  // wipe the whole demo window except the one real 2026-08-19 Westlands opening
  const res = await pool.query(
    `DELETE FROM submissions
     WHERE shift_date = ANY($1::date[])
       AND NOT (outlet_id = (SELECT id FROM outlets WHERE name='Westlands')
                AND section='opening' AND shift_date=$2)`,
    [dates, END_DATE]
  );
  console.log(`Wiped ${res.rowCount} demo submissions.`);
}

async function main() {
  const pool = getPool();

  if (process.argv.includes('--wipe')) {
    await wipe(pool);
    process.exit(0);
  }

  const { rows: admins } = await pool.query("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1");
  const adminId = admins[0].id;
  const { rows: outlets } = await pool.query('SELECT id, name FROM outlets ORDER BY id');
  const { rows: items } = await pool.query(
    'SELECT id, section, label, category, expected_answer FROM checklist_items WHERE active = TRUE ORDER BY sort_order'
  );
  const bySection = {};
  for (const s of SECTIONS) bySection[s] = items.filter((i) => i.section === s);

  let subCount = 0;
  let ansCount = 0;
  let photoCount = 0;

  for (let dayIdx = 0; dayIdx < DAYS; dayIdx++) {
    const date = dateStr(DAYS - 1 - dayIdx); // oldest first
    for (const outlet of outlets) {
      for (const section of SECTIONS) {
        const submittedAt = `${date} ${TIME[section]}:00`;
        const ins = await pool.query(
          `INSERT INTO submissions (outlet_id, section, submitted_by, shift_date, submitted_at)
           VALUES ($1,$2,$3,$4,$5)
           ON CONFLICT (outlet_id, section, shift_date) DO NOTHING
           RETURNING id`,
          [outlet.id, section, adminId, date, submittedAt]
        );
        if (ins.rows.length === 0) continue; // already existed (the real one)
        const subId = ins.rows[0].id;
        subCount += 1;

        let photoBudget = Math.random() < 0.28 ? 1 : 0; // ~1 photo on some submissions
        for (const item of bySection[section]) {
          const pass = Math.random() < passProb(outlet.name, dayIdx, item);
          const answer = pass ? item.expected_answer : !item.expected_answer;
          const flagged = !pass;
          const comment = flagged ? COMMENTS[Math.floor(Math.random() * COMMENTS.length)] : null;
          const a = await pool.query(
            `INSERT INTO submission_answers (submission_id, checklist_item_id, answer, comment, flagged)
             VALUES ($1,$2,$3,$4,$5) RETURNING id`,
            [subId, item.id, answer, comment, flagged]
          );
          ansCount += 1;
          if (flagged && photoBudget > 0) {
            await pool.query(
              `INSERT INTO attachments (submission_answer_id, mime_type, byte_size, data, uploaded_by)
               VALUES ($1,'image/jpeg',$2,$3,$4)`,
              [a.rows[0].id, JPEG.length, JPEG, adminId]
            );
            photoBudget -= 1;
            photoCount += 1;
          }
        }
      }
    }
  }

  console.log(`Seeded demo inspections: ${subCount} submissions, ${ansCount} answers, ${photoCount} photos.`);
  console.log(`Range: ${dateStr(DAYS - 1)} → ${END_DATE}, both stores.`);
  process.exit(0);
}

main().catch((err) => {
  console.error('Demo seed failed:', err);
  process.exit(1);
});
