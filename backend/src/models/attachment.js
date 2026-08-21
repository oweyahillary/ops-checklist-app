/**
 * models/attachment.js
 *
 * Query functions for the attachments table — photo evidence. Bytes live
 * either inline in Postgres (BYTEA) or in Cloudflare R2, decided per-upload by
 * services/storage.js. Either way getAttachment returns a Buffer, so the serve
 * route and the PDF generator don't care where the bytes came from. Photos are
 * uploaded during form fill (orphaned, no answer yet), then linked to their
 * submission_answer inside the submit transaction.
 */

const { getPool } = require('../config/db');
const { isR2Enabled, putObject, getObject } = require('../services/storage');

/**
 * createAttachment({ data, mimeType, byteSize, uploadedBy })
 *   Params:  data (Buffer) — raw image bytes
 *            mimeType (string) — e.g. 'image/jpeg'
 *            byteSize (number)
 *            uploadedBy (number) — users.id
 *   Returns: Promise<{ id }>
 *   Purpose: Stores an uploaded photo, unlinked. When R2 is configured the
 *            bytes go to the bucket and only the object key is kept in Postgres;
 *            otherwise the bytes are stored inline (storage='db'). The returned
 *            id is held by the client and sent back with the submission to link.
 */
async function createAttachment({ data, mimeType, byteSize, uploadedBy }) {
  const pool = getPool();

  if (isR2Enabled()) {
    const { key } = await putObject({ buffer: data, contentType: mimeType });
    const { rows } = await pool.query(
      `INSERT INTO attachments (mime_type, byte_size, storage, object_key, uploaded_by)
       VALUES ($1, $2, 'r2', $3, $4)
       RETURNING id`,
      [mimeType, byteSize, key, uploadedBy]
    );
    return { id: rows[0].id };
  }

  const { rows } = await pool.query(
    `INSERT INTO attachments (mime_type, byte_size, storage, data, uploaded_by)
     VALUES ($1, $2, 'db', $3, $4)
     RETURNING id`,
    [mimeType, byteSize, data, uploadedBy]
  );
  return { id: rows[0].id };
}

/**
 * getAttachment(id)
 *   Returns: Promise<{ mimeType, byteSize, data } | null>  (data is a Buffer)
 *   Purpose: Fetches raw bytes to serve the image back to the client (and to
 *            embed in the PDF). Reads from R2 when the row was stored there,
 *            transparently — callers always get a Buffer in `data`.
 */
async function getAttachment(id) {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT mime_type, byte_size, storage, object_key, data
     FROM attachments WHERE id = $1`,
    [id]
  );
  const row = rows[0];
  if (!row) return null;

  if (row.storage === 'r2') {
    const { buffer } = await getObject(row.object_key);
    return { mimeType: row.mime_type, byteSize: row.byte_size, data: buffer };
  }
  return { mimeType: row.mime_type, byteSize: row.byte_size, data: row.data };
}

/**
 * linkAttachments(client, answerId, attachmentIds)
 *   Params:  client — a pg client already inside the submit transaction
 *            answerId (number) — the submission_answers.id just inserted
 *            attachmentIds (number[]) — ids returned by createAttachment
 *   Returns: Promise<void>
 *   Purpose: Attaches freshly-uploaded photos to their answer. Only links
 *            rows that are still unlinked (submission_answer_id IS NULL), so a
 *            client can't graft someone else's photo onto its submission.
 */
async function linkAttachments(client, answerId, attachmentIds) {
  if (!attachmentIds || attachmentIds.length === 0) return;
  const ids = attachmentIds.map(Number).filter((n) => Number.isInteger(n));
  if (ids.length === 0) return;
  await client.query(
    `UPDATE attachments SET submission_answer_id = $1
     WHERE id = ANY($2::int[]) AND submission_answer_id IS NULL`,
    [answerId, ids]
  );
}

module.exports = { createAttachment, getAttachment, linkAttachments };
