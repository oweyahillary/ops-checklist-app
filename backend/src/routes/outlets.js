/**
 * routes/outlets.js  (mount at /api/outlets) — ADMIN ONLY
 *
 *   GET  /            — list stores incl. removed ({ id, name, active, created_at })
 *   POST /            — create a store ({ name })
 *   PATCH /:id        — rename a store ({ name })
 *   POST /:id/active  — remove/restore a store ({ active })
 *
 * "Remove" is soft (active=false) so a store's inspection history survives and
 * it can be restored. Store names are unique (case-insensitive).
 */

const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const {
  listOutletsAdmin,
  getOutletById,
  getOutletByName,
  createOutlet,
  updateOutlet,
  setOutletActive,
  countOutletSubmissions,
  deleteOutlet,
} = require('../models/outlet');

const router = express.Router();
router.use(requireAuth, requireRole('admin'));
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

// Optional manager email — validate only when a non-empty value is given.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function readManagerEmail(body) {
  const raw = (body.managerEmail || '').trim();
  if (!raw) return { email: null };
  if (!EMAIL_RE.test(raw)) return { error: 'Manager email is not a valid email address' };
  return { email: raw };
}

router.get('/', wrap(async (req, res) => res.json(await listOutletsAdmin())));

router.post('/', wrap(async (req, res) => {
  const name = (req.body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Store name is required' });
  const mgr = readManagerEmail(req.body);
  if (mgr.error) return res.status(400).json({ error: mgr.error });
  if (await getOutletByName(name)) return res.status(409).json({ error: 'A store with that name already exists' });

  const outlet = await createOutlet(name, mgr.email);
  res.status(201).json(outlet);
}));

router.patch('/:id', wrap(async (req, res) => {
  const id = Number(req.params.id);
  const name = (req.body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Store name is required' });
  const mgr = readManagerEmail(req.body);
  if (mgr.error) return res.status(400).json({ error: mgr.error });

  const existing = await getOutletByName(name);
  if (existing && existing.id !== id) {
    return res.status(409).json({ error: 'A store with that name already exists' });
  }

  const outlet = await updateOutlet(id, name, mgr.email);
  if (!outlet) return res.status(404).json({ error: 'Not found' });
  res.json(outlet);
}));

router.post('/:id/active', wrap(async (req, res) => {
  const outlet = await setOutletActive(Number(req.params.id), !!req.body.active);
  if (!outlet) return res.status(404).json({ error: 'Not found' });
  res.json(outlet);
}));

// Permanent hard delete — only for stores with no inspection history. A store
// with submissions is blocked (409) so its records/reports can't be orphaned;
// remove (soft delete) it instead.
router.delete('/:id', wrap(async (req, res) => {
  const id = Number(req.params.id);
  const outlet = await getOutletById(id);
  if (!outlet) return res.status(404).json({ error: 'Not found' });

  if (await countOutletSubmissions(id) > 0) {
    return res.status(409).json({
      error: 'This store has inspection history and can’t be deleted. Archive it instead — its history is kept.',
    });
  }

  try {
    await deleteOutlet(id);
  } catch (e) {
    // 23503 = FK violation (e.g. a user still references this store).
    if (e.code === '23503') {
      return res.status(409).json({ error: 'This store is still referenced elsewhere and can’t be permanently deleted.' });
    }
    throw e;
  }
  res.json({ id, deleted: true });
}));

module.exports = router;
