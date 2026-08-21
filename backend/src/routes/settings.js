/**
 * routes/settings.js  (mount at /api/settings)
 *   GET  /  — any logged-in user (the checklist form needs require_photo_all)
 *   PATCH / — admin only; body is a partial settings object, e.g. { require_photo_all: true }
 */

const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const { getSettings, setSetting } = require('../models/settings');

const router = express.Router();
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

router.get('/', requireAuth, wrap(async (req, res) => res.json(await getSettings())));

router.patch('/', requireAuth, requireRole('admin'), wrap(async (req, res) => {
  let settings = await getSettings();
  if (typeof req.body.require_photo_all === 'boolean') {
    settings = await setSetting('require_photo_all', req.body.require_photo_all);
  }
  res.json(settings);
}));

module.exports = router;
