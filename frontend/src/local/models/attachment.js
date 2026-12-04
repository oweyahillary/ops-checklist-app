/**
 * local/models/attachment.js — photo evidence on the device.
 *
 * Mirrors backend/src/models/attachment.js, but bytes go to a file on the
 * phone (storage='file', object_key = path — see local/photos.js) instead of
 * Postgres/R2. Photos synced from the server arrive as storage='remote' and
 * are downloaded the first time they're viewed (local/sync.js), then kept as files.
 */

import { getPool } from '../db.js';
import { savePhoto, readPhoto } from '../photos.js';

/** createAttachment({ blob, mimeType, uploadedBy }) -> { id, byteSize } (unlinked) */
async function createAttachment({ blob, mimeType, uploadedBy }) {
  const { key } = await savePhoto(blob);
  const { rows } = await getPool().query(
    `INSERT INTO attachments (mime_type, byte_size, storage, object_key, uploaded_by)
     VALUES ($1, $2, 'file', $3, $4)
     RETURNING id`,
    [mimeType || 'image/jpeg', blob.size, key, uploadedBy]
  );
  return { id: rows[0].id, byteSize: blob.size };
}

/** getAttachment(id) -> { mimeType, byteSize, data: Uint8Array } | null */
async function getAttachment(id) {
  const { rows } = await getPool().query(
    'SELECT uuid, mime_type, byte_size, storage, object_key, data FROM attachments WHERE id = $1',
    [id]
  );
  const row = rows[0];
  if (!row) return null;
  let data = null;
  if (row.storage === 'file') data = await readPhoto(row.object_key);
  else if (row.storage === 'remote') {
    const { fetchRemotePhoto } = await import('../sync.js');
    data = await fetchRemotePhoto(row.uuid);
  } else if (row.data) data = row.data;
  if (!data) return null;
  return { mimeType: row.mime_type, byteSize: row.byte_size, data };
}

/** linkAttachments(client, answerId, attachmentIds) — same rules as the server. */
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

export { createAttachment, getAttachment, linkAttachments };
