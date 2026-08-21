/**
 * routes/checklistAdmin.js  (mount at /api/checklist-items) — ADMIN ONLY
 *
 * Manage the checklist questions/categories:
 *   GET  /            — every item (active + inactive)
 *   POST /            — add a question
 *   PATCH /:id        — edit wording/category/settings
 *   POST /:id/active  — deactivate/restore ({ active }) — soft delete, keeps history
 *   POST /:id/move    — reorder within its section ({ direction: 'up'|'down' })
 */

const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const {
  listAllItems,
  createItem,
  updateItem,
  setItemActive,
  moveItem,
  renameCategory,
} = require('../models/checklistItem');

const router = express.Router();
router.use(requireAuth, requireRole('admin'));
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
const SECTIONS = ['opening', 'shift', 'closing'];

router.get('/', wrap(async (req, res) => res.json(await listAllItems())));

router.post('/', wrap(async (req, res) => {
  const { section, category, label, expectedAnswer, requiresEvidence } = req.body;
  if (!SECTIONS.includes(section)) return res.status(400).json({ error: 'Invalid section' });
  if (!label || !label.trim()) return res.status(400).json({ error: 'Question text is required' });
  const item = await createItem({
    section,
    category: category && category.trim() ? category.trim() : null,
    label: label.trim(),
    expectedAnswer: expectedAnswer !== false,
    requiresEvidence: !!requiresEvidence,
  });
  res.status(201).json(item);
}));

router.patch('/:id', wrap(async (req, res) => {
  const { label, category, expectedAnswer, requiresEvidence } = req.body;
  if (!label || !label.trim()) return res.status(400).json({ error: 'Question text is required' });
  const item = await updateItem(Number(req.params.id), {
    label: label.trim(),
    category: category && category.trim() ? category.trim() : null,
    expectedAnswer: expectedAnswer !== false,
    requiresEvidence: !!requiresEvidence,
  });
  if (!item) return res.status(404).json({ error: 'Not found' });
  res.json(item);
}));

router.post('/rename-category', wrap(async (req, res) => {
  const { section, from, to } = req.body;
  if (!SECTIONS.includes(section)) return res.status(400).json({ error: 'Invalid section' });
  if (!from || !to || !to.trim()) return res.status(400).json({ error: 'from and to are required' });
  res.json(await renameCategory(section, from, to.trim()));
}));

router.post('/:id/active', wrap(async (req, res) => {
  const item = await setItemActive(Number(req.params.id), !!req.body.active);
  if (!item) return res.status(404).json({ error: 'Not found' });
  res.json(item);
}));

router.post('/:id/move', wrap(async (req, res) => {
  const result = await moveItem(Number(req.params.id), req.body.direction === 'up' ? 'up' : 'down');
  if (!result) return res.status(404).json({ error: 'Not found' });
  res.json(result);
}));

module.exports = router;
