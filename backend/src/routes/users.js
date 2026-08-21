/**
 * routes/users.js  (mount at /api/users) — ADMIN ONLY
 *
 *   GET  /            — list users (no pin_hash)
 *   POST /            — create a user ({ name, role: 'admin'|'staff', pin })
 *   POST /:id/active  — deactivate/reactivate ({ active })
 *
 * PIN-only login means each PIN must be unique among active users.
 */

const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const {
  listUsers,
  createUser,
  findByPin,
  setUserActive,
  updateUser,
  resetPin,
} = require('../models/user');

const router = express.Router();
router.use(requireAuth, requireRole('admin'));
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
const ROLES = ['admin', 'staff'];

router.get('/', wrap(async (req, res) => res.json(await listUsers())));

router.post('/', wrap(async (req, res) => {
  const { name, role, pin } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'Name is required' });
  if (!ROLES.includes(role)) return res.status(400).json({ error: 'Role must be admin or staff' });
  if (!pin || !/^\d{4}$/.test(String(pin))) return res.status(400).json({ error: 'PIN must be 4 digits' });
  if (await findByPin(String(pin))) return res.status(409).json({ error: 'That PIN is already in use' });

  const user = await createUser({ outletId: null, name: name.trim(), role, pin: String(pin) });
  res.status(201).json(user);
}));

router.patch('/:id', wrap(async (req, res) => {
  const id = Number(req.params.id);
  const { name, role, pin } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'Name is required' });
  if (!ROLES.includes(role)) return res.status(400).json({ error: 'Role must be admin or staff' });

  if (pin !== undefined && pin !== '' && pin !== null) {
    if (!/^\d{4}$/.test(String(pin))) return res.status(400).json({ error: 'PIN must be 4 digits' });
    const existing = await findByPin(String(pin));
    if (existing && existing.id !== id) return res.status(409).json({ error: 'That PIN is already in use' });
    await resetPin(id, String(pin));
  }

  const user = await updateUser(id, { name: name.trim(), role });
  if (!user) return res.status(404).json({ error: 'Not found' });
  res.json(user);
}));

router.post('/:id/active', wrap(async (req, res) => {
  const user = await setUserActive(Number(req.params.id), !!req.body.active);
  if (!user) return res.status(404).json({ error: 'Not found' });
  res.json(user);
}));

module.exports = router;
