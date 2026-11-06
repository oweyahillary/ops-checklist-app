/**
 * local/models/ — ported verbatim from backend/src/models/ (same SQL, runs on PGlite).
 * models/submission.js
 *
 * Query functions for submissions + submission_answers.
 * A "submission" is one outlet completing one section (opening/shift/
 * closing) on one date. Enforced unique by the DB
 * (outlet_id, section, shift_date) — see docs/schema.sql.
 */

import { getPool } from '../db.js';
import { getExpectedAnswersBySection } from './checklistItem.js';
import { linkAttachments } from './attachment.js';

/**
 * createSubmission({ outletId, section, submittedBy, shiftDate, answers })
 *   Params:  outletId (number)
 *            section (string: 'opening' | 'shift' | 'closing')
 *            submittedBy (number) — users.id of the submitting staff member
 *            shiftDate (string, 'YYYY-MM-DD')
 *            answers (Array<{ checklistItemId: number, answer: boolean,
 *                     comment?: string, attachmentIds?: number[] }>)
 *   Returns: Promise<{ id, outletId, section, shiftDate, submittedAt, flaggedCount }>
 *   Throws:  Error('DUPLICATE_SUBMISSION') if this outlet/section/date was
 *              already submitted (DB unique constraint violation, code 23505)
 *            Error('INVALID_ITEMS') if any checklistItemId doesn't belong
 *              to the given section (guards against a stale/tampered form
 *              payload)
 *   Purpose: The core write path. Validates every answer's item belongs to
 *            the section, then inserts the submission + all answers in a
 *            single transaction — either the whole checklist is recorded
 *            or none of it is. Each answer is flagged when it differs from
 *            the item's expected_answer (the compliant answer), so
 *            negatively phrased items ("Yes" is the problem) flag correctly.
 */
async function createSubmission({ outletId, section, submittedBy, shiftDate, answers }) {
  if (!answers || answers.length === 0) {
    throw new Error('EMPTY_ANSWERS');
  }

  const expectedById = await getExpectedAnswersBySection(section);
  const hasInvalidItem = answers.some((a) => !expectedById.has(a.checklistItemId));
  if (hasInvalidItem) {
    throw new Error('INVALID_ITEMS');
  }

  // An answer is flagged when it isn't the item's compliant answer.
  const isFlagged = (a) => a.answer !== expectedById.get(a.checklistItemId);

  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const submissionResult = await client.query(
      `INSERT INTO submissions (outlet_id, section, submitted_by, shift_date)
       VALUES ($1, $2, $3, $4)
       RETURNING id, outlet_id, section, shift_date, submitted_at`,
      [outletId, section, submittedBy, shiftDate]
    );
    const submission = submissionResult.rows[0];

    for (const a of answers) {
      const { rows } = await client.query(
        `INSERT INTO submission_answers (submission_id, checklist_item_id, answer, comment, flagged)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [submission.id, a.checklistItemId, a.answer, a.comment || null, isFlagged(a)]
      );
      await linkAttachments(client, rows[0].id, a.attachmentIds);
    }

    await client.query('COMMIT');

    return {
      id: submission.id,
      outletId: submission.outlet_id,
      section: submission.section,
      shiftDate: submission.shift_date,
      submittedAt: submission.submitted_at,
      flaggedCount: answers.filter(isFlagged).length,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      throw new Error('DUPLICATE_SUBMISSION');
    }
    throw err;
  } finally {
    client.release();
  }
}

/**
 * getSubmission(outletId, section, shiftDate)
 *   Params:  outletId (number), section (string), shiftDate (string 'YYYY-MM-DD')
 *   Returns: Promise<{ id, outletId, section, shiftDate, submittedAt, submittedBy, answers } | null>
 *            where answers is Array<{ itemId, label, answer, comment, flagged }>
 *   Purpose: Fetches one completed submission with its answers joined to
 *            item labels, e.g. to show "what did outlet X submit for
 *            opening today" on the admin dashboard, or to let staff review
 *            what was already recorded.
 */
async function getSubmission(outletId, section, shiftDate) {
  const pool = getPool();

  const { rows: subRows } = await pool.query(
    `SELECT id, outlet_id, section, shift_date, submitted_at, submitted_by
     FROM submissions
     WHERE outlet_id = $1 AND section = $2 AND shift_date = $3`,
    [outletId, section, shiftDate]
  );
  const submission = subRows[0];
  if (!submission) return null;

  const { rows: answerRows } = await pool.query(
    `SELECT sa.checklist_item_id AS item_id, ci.label, sa.answer, sa.comment, sa.flagged,
            COALESCE((SELECT array_agg(att.id ORDER BY att.id)
                      FROM attachments att WHERE att.submission_answer_id = sa.id), '{}') AS photo_ids
     FROM submission_answers sa
     JOIN checklist_items ci ON ci.id = sa.checklist_item_id
     WHERE sa.submission_id = $1
     ORDER BY ci.sort_order ASC`,
    [submission.id]
  );

  return {
    id: submission.id,
    outletId: submission.outlet_id,
    section: submission.section,
    shiftDate: submission.shift_date,
    submittedAt: submission.submitted_at,
    submittedBy: submission.submitted_by,
    answers: answerRows.map((r) => ({
      itemId: r.item_id,
      label: r.label,
      answer: r.answer,
      comment: r.comment,
      flagged: r.flagged,
      photoIds: r.photo_ids,
    })),
  };
}

/**
 * listSubmissionsForDate(shiftDate)
 *   Params:  shiftDate (string 'YYYY-MM-DD')
 *   Returns: Promise<Array<{ outletId, outletName, section, submittedAt, flaggedCount }>>
 *   Purpose: Powers the admin "today's status across outlets" view — one
 *            row per submission that exists for the date, with a count of
 *            flagged answers. Outlets/sections with no row for the date
 *            simply haven't submitted yet (the frontend can diff this
 *            against the full outlet list to show what's missing).
 */
async function listSubmissionsForDate(shiftDate) {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT s.outlet_id, o.name AS outlet_name, s.section, s.submitted_at,
            COUNT(sa.id) FILTER (WHERE sa.flagged) AS flagged_count
     FROM submissions s
     JOIN outlets o ON o.id = s.outlet_id
     LEFT JOIN submission_answers sa ON sa.submission_id = s.id
     WHERE s.shift_date = $1
     GROUP BY s.id, o.name
     ORDER BY o.name ASC, s.section ASC`,
    [shiftDate]
  );
  return rows.map((r) => ({
    outletId: r.outlet_id,
    outletName: r.outlet_name,
    section: r.section,
    submittedAt: r.submitted_at,
    flaggedCount: Number(r.flagged_count),
  }));
}

/**
 * listFlaggedAnswers({ outletId, dateFrom, dateTo })
 *   Params:  outletId (number, optional — omit for all outlets)
 *            dateFrom, dateTo (string 'YYYY-MM-DD', optional range filter)
 *   Returns: Promise<Array<{ outletName, section, shiftDate, label, comment, submittedAt }>>
 *   Purpose: Powers the "flagged items" admin view — every "No" answer in
 *            range, newest first. This is also the query to build the
 *            "recurring issues" report later (group by label, count).
 */
async function listFlaggedAnswers({ outletId, dateFrom, dateTo } = {}) {
  const pool = getPool();
  const conditions = ['sa.flagged = TRUE'];
  const params = [];

  if (outletId) {
    params.push(outletId);
    conditions.push(`s.outlet_id = $${params.length}`);
  }
  if (dateFrom) {
    params.push(dateFrom);
    conditions.push(`s.shift_date >= $${params.length}`);
  }
  if (dateTo) {
    params.push(dateTo);
    conditions.push(`s.shift_date <= $${params.length}`);
  }

  const { rows } = await pool.query(
    `SELECT o.name AS outlet_name, s.section, s.shift_date, ci.label, sa.comment, s.submitted_at,
            COALESCE((SELECT array_agg(att.id ORDER BY att.id)
                      FROM attachments att WHERE att.submission_answer_id = sa.id), '{}') AS photo_ids
     FROM submission_answers sa
     JOIN submissions s ON s.id = sa.submission_id
     JOIN outlets o ON o.id = s.outlet_id
     JOIN checklist_items ci ON ci.id = sa.checklist_item_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY s.submitted_at DESC`,
    params
  );

  return rows.map((r) => ({
    outletName: r.outlet_name,
    section: r.section,
    shiftDate: r.shift_date,
    label: r.label,
    comment: r.comment,
    submittedAt: r.submitted_at,
    photoIds: r.photo_ids,
  }));
}

/**
 * getSubmittedSections(outletId, shiftDate) -> Promise<string[]>
 *   The sections a store has already submitted for a date. Used to detect when
 *   the day is complete (all of opening/shift/closing present) so the report
 *   email fires exactly once — when the final section lands.
 */
async function getSubmittedSections(outletId, shiftDate) {
  const pool = getPool();
  const { rows } = await pool.query(
    'SELECT section FROM submissions WHERE outlet_id = $1 AND shift_date = $2',
    [outletId, shiftDate]
  );
  return rows.map((r) => r.section);
}

/**
 * getDayReport(outletId, shiftDate)
 *   Returns: Promise<{ outlet, sections, flags, totalFlags }>
 *     outlet   — { id, name, manager_email } (or null if the store is gone)
 *     sections — one row per submitted section: { section, submittedBy,
 *                submittedAt, total, flags }
 *     flags    — the flagged items across the day (from listFlaggedAnswers)
 *   Purpose: Everything the "day complete" report email needs.
 */
async function getDayReport(outletId, shiftDate) {
  const pool = getPool();

  const { rows: outletRows } = await pool.query(
    'SELECT id, name, manager_email FROM outlets WHERE id = $1',
    [outletId]
  );
  const outlet = outletRows[0] || null;

  const { rows: sectionRows } = await pool.query(
    `SELECT s.section, s.submitted_at, u.name AS submitted_by,
            COUNT(sa.id)::int AS total,
            COUNT(sa.id) FILTER (WHERE sa.flagged)::int AS flags
     FROM submissions s
     JOIN users u ON u.id = s.submitted_by
     LEFT JOIN submission_answers sa ON sa.submission_id = s.id
     WHERE s.outlet_id = $1 AND s.shift_date = $2
     GROUP BY s.id, u.name
     ORDER BY s.submitted_at ASC`,
    [outletId, shiftDate]
  );

  const flags = await listFlaggedAnswers({ outletId, dateFrom: shiftDate, dateTo: shiftDate });

  return {
    outlet,
    sections: sectionRows.map((r) => ({
      section: r.section,
      submittedBy: r.submitted_by,
      submittedAt: r.submitted_at,
      total: r.total,
      flags: r.flags,
    })),
    flags,
    totalFlags: flags.length,
  };
}

export {
  createSubmission,
  getSubmission,
  listSubmissionsForDate,
  listFlaggedAnswers,
  getSubmittedSections,
  getDayReport,
};
