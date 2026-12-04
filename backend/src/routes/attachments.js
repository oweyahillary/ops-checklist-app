/**
 * routes/attachments.js  (mount at /api/attachments)
 *
 * Photo evidence upload/serve. Photos are uploaded while a staff member is
 * filling the checklist (before the submission exists); the returned id is
 * sent back with the submission to link the photo to its answer.
 */

const express = require('express');
const multer = require('multer');
const { requireAuth } = require('../middleware/auth');
const { createAttachment, getAttachment } = require('../models/attachment');

const router = express.Router();

// Express 4 doesn't catch rejected promises: forward them to errorHandler
// (a 500) instead of crashing the whole process.
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

const MAX_BYTES = 6 * 1024 * 1024; // 6 MB — client downscales before upload
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES },
  fileFilter: (req, file, cb) => {
    if (/^image\//.test(file.mimetype)) cb(null, true);
    else cb(new Error('NOT_AN_IMAGE'));
  },
});

/**
 * POST /api/attachments  — multipart/form-data, field name "photo"
 *   Response: 201 { id, byteSize }
 *             400 for a missing file, a non-image, or one over 6 MB
 */
router.post('/', requireAuth, (req, res, next) => {
  upload.single('photo')(req, res, async (err) => {
    if (err) {
      const msg =
        err.code === 'LIMIT_FILE_SIZE'
          ? 'Photo is too large (max 6 MB).'
          : 'That file isn’t an image.';
      return res.status(400).json({ error: msg });
    }
    if (!req.file) return res.status(400).json({ error: 'No photo provided.' });

    try {
      const { id } = await createAttachment({
        data: req.file.buffer,
        mimeType: req.file.mimetype,
        byteSize: req.file.size,
        uploadedBy: req.user.id,
      });
      res.status(201).json({ id, byteSize: req.file.size });
    } catch (e) {
      next(e);
    }
  });
});

/**
 * GET /api/attachments/:id  — serves the raw image bytes (any logged-in user)
 *   Response: 200 image/*  |  404 if not found
 */
router.get('/:id', requireAuth, wrap(async (req, res) => {
  const att = await getAttachment(Number(req.params.id));
  if (!att) return res.status(404).json({ error: 'Not found' });
  res.set('Content-Type', att.mimeType);
  res.set('Cache-Control', 'private, max-age=3600');
  res.send(att.data);
}));

module.exports = router;
