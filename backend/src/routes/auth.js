/**
 * routes/auth.js
 *
 * Login flow: pick outlet -> pick your name -> enter PIN -> get token.
 * Mounted at /api/auth in the main Express app (app.js, not yet built).
 */

const express = require('express');
const jwt = require('jsonwebtoken');
const { listOutlets } = require('../models/outlet');
const { listUsersByOutlet, findByPin } = require('../models/user');

const router = express.Router();

// Express 4 doesn't catch rejected promises: forward them to errorHandler
// (a 500) instead of crashing the whole process.
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
const JWT_SECRET = process.env.JWT_SECRET;
const TOKEN_EXPIRY = '12h'; // covers a full shift

/**
 * GET /api/auth/outlets
 *   Purpose: Step 1 of login — returns all outlets for the picker.
 *   Response: 200 [{ id, name }]
 */
router.get('/outlets', wrap(async (req, res) => {
  const outlets = await listOutlets();
  res.json(outlets);
}));

/**
 * GET /api/auth/outlets/:outletId/users
 *   Purpose: Step 2 of login — after picking an outlet, returns the staff
 *            list for that outlet so the user can pick their name.
 *   Response: 200 [{ id, name, role }]
 */
router.get('/outlets/:outletId/users', wrap(async (req, res) => {
  const outletId = Number(req.params.outletId);
  const users = await listUsersByOutlet(outletId);
  res.json(users);
}));

/**
 * POST /api/auth/login
 *   Body:    { pin (string) }
 *   Purpose: PIN-only login — the PIN alone identifies the user (no username
 *            step). Issues a JWT valid for 12h.
 *   Response: 200 { token, user: { id, name, role, outletId } }
 *             401 if no user has that PIN
 */
router.post('/login', wrap(async (req, res) => {
  const { pin } = req.body;

  if (!pin) {
    return res.status(400).json({ error: 'pin is required' });
  }

  const user = await findByPin(String(pin));
  if (!user) {
    return res.status(401).json({ error: 'Invalid PIN' });
  }

  const token = jwt.sign(
    { id: user.id, outletId: user.outlet_id, role: user.role },
    JWT_SECRET,
    { expiresIn: TOKEN_EXPIRY }
  );

  res.json({
    token,
    user: { id: user.id, name: user.name, role: user.role, outletId: user.outlet_id },
  });
}));

module.exports = router;
