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
  getOutletByName,
  createOutlet,
  renameOutlet,
  setOutletActive,
} = require('../models/outlet');

const router = express.Router();
router.use(requireAuth, requireRole('admin'));
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

router.get('/', wrap(async (req, res) => res.json(await listOutletsAdmin())));

router.post('/', wrap(async (req, res) => {
  const name = (req.body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Store name is required' });
  if (await getOutletByName(name)) return res.status(409).json({ error: 'A store with that name already exists' });

  const outlet = await createOutlet(name);
  res.status(201).json(outlet);
}));

router.patch('/:id', wrap(async (req, res) => {
  const id = Number(req.params.id);
  const name = (req.body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Store name is required' });

  const existing = await getOutletByName(name);
  if (existing && existing.id !== id) {
    return res.status(409).json({ error: 'A store with that name already exists' });
  }

  const outlet = await renameOutlet(id, name);
  if (!outlet) return res.status(404).json({ error: 'Not found' });
  res.json(outlet);
}));

router.post('/:id/active', wrap(async (req, res) => {
  const outlet = await setOutletActive(Number(req.params.id), !!req.body.active);
  if (!outlet) return res.status(404).json({ error: 'Not found' });
  res.json(outlet);
}));

module.exports = router;
