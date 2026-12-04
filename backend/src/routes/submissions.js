/**
 * routes/submissions.js
 *
 * Mounted at /api/submissions in the main Express app (app.js, not yet
 * built — see README "Future" note). All routes require a valid token
 * (requireAuth); admin/manager-only routes additionally chain requireRole.
 */

const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const { listItemsBySection } = require('../models/checklistItem');
const { getOutletById } = require('../models/outlet');
const {
  createSubmission,
  getSubmission,
  listSubmissionsForDate,
  listFlaggedAnswers,
} = require('../models/submission');
const { streamFlaggedReport } = require('../reports/flaggedReportPdf');
const { notifyIfDayComplete } = require('../services/reportNotifier');

const router = express.Router();

// Express 4 doesn't catch rejected promises: forward them to errorHandler
// (a 500) instead of crashing the whole process.
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
const VALID_SECTIONS = ['opening', 'shift', 'closing'];

/**
 * GET /api/submissions/checklist-items/:section
 *   Purpose: Frontend calls this to render the checklist form before any
 *            answers exist. No role restriction beyond being logged in —
 *            any staff member needs this to see what to fill out.
 *   Response: 200 [{ id, label, sort_order, expectedAnswer }]
 *             400 if section isn't opening/shift/closing
 */
router.get('/checklist-items/:section', requireAuth, wrap(async (req, res) => {
  const { section } = req.params;
  if (!VALID_SECTIONS.includes(section)) {
    return res.status(400).json({ error: 'Invalid section' });
  }
  const items = await listItemsBySection(section);
  res.json(items);
}));

/**
 * POST /api/submissions
 *   Body:    { outletId, section, shiftDate, answers: [{ checklistItemId, answer, comment?, attachmentIds? }] }
 *   Purpose: An admin picks a store then submits a completed checklist for it,
 *            so `outletId` (the picked store) comes from the body; `submittedBy`
 *            still comes from the auth token (who's logged in).
 *   Response: 201 { id, outletId, section, shiftDate, submittedAt, flaggedCount }
 *             409 if this outlet/section/date was already submitted
 *             400 for invalid section/outlet, missing answers, or an answer
 *                 referencing an item outside the given section
 */
router.post('/', requireAuth, wrap(async (req, res) => {
  const { outletId, section, shiftDate, answers } = req.body;

  if (!VALID_SECTIONS.includes(section)) {
    return res.status(400).json({ error: 'Invalid section' });
  }
  if (!shiftDate) {
    return res.status(400).json({ error: 'shiftDate is required' });
  }
  if (!outletId || !(await getOutletById(Number(outletId)))) {
    return res.status(400).json({ error: 'A valid outletId (store) is required' });
  }

  try {
    const result = await createSubmission({
      outletId: Number(outletId),
      section,
      submittedBy: req.user.id,
      shiftDate,
      answers,
    });
    res.status(201).json(result);

    // Fire-and-forget: once this store has submitted all three sections for the
    // day, email the report to the admins + the store's manager. Never let an
    // email problem affect the submission response (already sent above).
    notifyIfDayComplete(Number(outletId), shiftDate).catch((e) =>
      console.error('[reportNotifier] failed:', e.message)
    );
  } catch (err) {
    if (err.message === 'DUPLICATE_SUBMISSION') {
      return res.status(409).json({ error: 'Already submitted for this outlet/section/date' });
    }
    if (err.message === 'INVALID_ITEMS' || err.message === 'EMPTY_ANSWERS') {
      return res.status(400).json({ error: err.message });
    }
    console.error('Submission failed:', err.message);
    return res.status(500).json({ error: 'Could not save the checklist' });
  }
}));

/**
 * GET /api/submissions/mine/:section/:shiftDate
 *   Purpose: Staff/manager checking what their own outlet already
 *            submitted for a given section/date (e.g. to confirm it went
 *            through, or review flagged comments).
 *   Response: 200 submission object (see models/submission.js getSubmission)
 *             404 if nothing submitted yet
 */
router.get('/mine/:section/:shiftDate', requireAuth, wrap(async (req, res) => {
  const { section, shiftDate } = req.params;
  const submission = await getSubmission(req.user.outletId, section, shiftDate);
  if (!submission) {
    return res.status(404).json({ error: 'No submission found' });
  }
  res.json(submission);
}));

/**
 * GET /api/submissions/outlet/:outletId/:section/:shiftDate
 *   Purpose: Manager/admin viewing a SPECIFIC OTHER outlet's submission.
 *            Restricted — staff can only ever see their own outlet
 *            (use /mine instead).
 *   Response: same shape as /mine, 404 if not found
 */
router.get(
  '/outlet/:outletId/:section/:shiftDate',
  requireAuth,
  requireRole('manager', 'admin'),
  wrap(async (req, res) => {
    const { outletId, section, shiftDate } = req.params;
    const submission = await getSubmission(Number(outletId), section, shiftDate);
    if (!submission) {
      return res.status(404).json({ error: 'No submission found' });
    }
    res.json(submission);
  })
);

/**
 * GET /api/submissions/today
 *   Query:   ?date=YYYY-MM-DD (optional, defaults to today server-side)
 *   Purpose: Admin dashboard's main view — every submission recorded for
 *            the date, across all outlets, with flagged counts. Compare
 *            against the full outlet list client-side to show who HASN'T
 *            submitted yet.
 *   Response: 200 [{ outletId, outletName, section, submittedAt, flaggedCount }]
 */
router.get('/today', requireAuth, requireRole('manager', 'admin'), wrap(async (req, res) => {
  const shiftDate = req.query.date || new Date().toISOString().slice(0, 10);
  const rows = await listSubmissionsForDate(shiftDate);
  res.json(rows);
}));

/**
 * GET /api/submissions/flagged
 *   Query:   ?outletId=&dateFrom=&dateTo= (all optional)
 *   Purpose: Admin "flagged items" view — every "No" answer in range,
 *            newest first. Manager role is naturally scoped by only
 *            passing their own outletId from the frontend; admins can
 *            omit outletId to see everything.
 *   Response: 200 [{ outletName, section, shiftDate, label, comment, submittedAt }]
 */
router.get('/flagged', requireAuth, requireRole('manager', 'admin'), wrap(async (req, res) => {
  const { outletId, dateFrom, dateTo } = req.query;
  const rows = await listFlaggedAnswers({
    outletId: outletId ? Number(outletId) : undefined,
    dateFrom,
    dateTo,
  });
  res.json(rows);
}));

/**
 * GET /api/submissions/report.pdf
 *   Query:   ?outletId=&dateFrom=&dateTo= (all optional — same as /flagged)
 *   Purpose: Downloadable PDF of the flagged-items report for a date range,
 *            with photo evidence embedded. Manager/admin only.
 *   Response: 200 application/pdf (attachment)
 */
router.get('/report.pdf', requireAuth, requireRole('manager', 'admin'), wrap(async (req, res) => {
  const { outletId, dateFrom, dateTo } = req.query;
  const rows = await listFlaggedAnswers({
    outletId: outletId ? Number(outletId) : undefined,
    dateFrom,
    dateTo,
  });
  const rangeLabel =
    dateFrom || dateTo ? `Dates: ${dateFrom || '…'} to ${dateTo || '…'}` : 'All dates';

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="flagged-report.pdf"');
  await streamFlaggedReport(res, { rows, rangeLabel });
}));

module.exports = router;
