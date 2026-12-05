/**
 * routes/inspections.js  (mount at /api/inspections)
 *
 * Store-based inspection browsing for managers/admins:
 *   GET /outlets                     — stores summary (latest score + flags)
 *   GET /:outletId                   — a store's inspection history
 *   GET /:outletId/:date             — full report (all items + photos)
 *   GET /:outletId/:date/report.pdf  — full report as a downloadable PDF
 *
 * Route order matters: the literal /outlets and the /report.pdf paths are
 * declared before the generic /:outletId(/:date) matchers.
 */

const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const {
  listOutletsSummary,
  listInspectionsForOutlet,
  getInspectionReport,
} = require('../models/inspection');
const { getInsights, listFlags } = require('../models/insights');
const { streamInspectionReport } = require('../reports/inspectionReportPdf');

const router = express.Router();

router.use(requireAuth, requireRole('manager', 'admin'));

// Forward any async error to the app error handler instead of crashing.
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

router.get('/outlets', wrap(async (req, res) => {
  res.json(await listOutletsSummary());
}));

router.get('/insights', wrap(async (req, res) => {
  const days = req.query.days ? Number(req.query.days) : null;
  const outletId = req.query.outletId ? Number(req.query.outletId) : null;
  res.json(await getInsights(days, outletId));
}));

router.get('/flags', wrap(async (req, res) => {
  const { label, outletId, category, days } = req.query;
  res.json(await listFlags({ label, outletId, category, days }));
}));

router.get('/:outletId/:date/report.pdf', wrap(async (req, res) => {
  const report = await getInspectionReport(Number(req.params.outletId), req.params.date);
  if (!report) return res.status(404).json({ error: 'No inspection for that store/date' });

  const branch = report.outletName.replace(/\s+/g, '-').toLowerCase();
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="inspection-${branch}-${report.date}.pdf"`);
  await streamInspectionReport(res, report);
}));

router.get('/:outletId/:date', wrap(async (req, res) => {
  const report = await getInspectionReport(Number(req.params.outletId), req.params.date);
  if (!report) return res.status(404).json({ error: 'No inspection for that store/date' });
  res.json(report);
}));

router.get('/:outletId', wrap(async (req, res) => {
  res.json(await listInspectionsForOutlet(Number(req.params.outletId)));
}));

module.exports = router;
