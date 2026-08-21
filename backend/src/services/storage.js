/**
 * services/storage.js
 *
 * Object storage for photo evidence. Two backends, chosen at runtime by
 * whether the R2_* env vars are set:
 *
 *   - 'db'  (default): bytes live inline in Postgres (attachments.data BYTEA).
 *            Zero infra — great for local dev and the self-contained pilot.
 *   - 'r2'  (when configured): bytes live in a Cloudflare R2 bucket and only
 *            the object key is kept in Postgres. Keeps the database tiny so it
 *            fits Neon's free tier, and R2's egress is free.
 *
 * The AWS SDK (R2 is S3-compatible) is *lazily* required inside the R2 path,
 * so a plain local install that never sets the R2_* vars doesn't need the
 * dependency loaded at all.
 */

const crypto = require('crypto');

const EXT_BY_MIME = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/gif': 'gif',
};

/**
 * isR2Enabled() -> boolean
 * True only when every credential R2 needs is present. Missing any one falls
 * back to in-DB storage, so a half-configured env can never silently drop bytes.
 */
function isR2Enabled() {
  return Boolean(
    process.env.R2_ACCOUNT_ID &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      process.env.R2_BUCKET
  );
}

let _client = null;
function client() {
  if (_client) return _client;
  // Lazy require: only pulled in when R2 is actually configured.
  const { S3Client } = require('@aws-sdk/client-s3');
  _client = new S3Client({
    region: 'auto',
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    },
  });
  return _client;
}

function bucket() {
  return process.env.R2_BUCKET;
}

/**
 * putObject({ buffer, contentType }) -> Promise<{ key }>
 * Uploads the bytes under a date-partitioned, unguessable key.
 */
async function putObject({ buffer, contentType }) {
  const { PutObjectCommand } = require('@aws-sdk/client-s3');
  const now = new Date();
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const ext = EXT_BY_MIME[contentType] || 'bin';
  const key = `photos/${yyyy}/${mm}/${crypto.randomUUID()}.${ext}`;
  await client().send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      Body: buffer,
      ContentType: contentType,
    })
  );
  return { key };
}

/**
 * getObject(key) -> Promise<{ buffer, contentType }>
 * Streams the object back into a Buffer. The backend proxies these bytes to
 * the client (photos stay private behind the JWT — never public R2 URLs), and
 * the PDF generator embeds them the same way it embeds in-DB bytes.
 */
async function getObject(key) {
  const { GetObjectCommand } = require('@aws-sdk/client-s3');
  const res = await client().send(
    new GetObjectCommand({ Bucket: bucket(), Key: key })
  );
  const bytes = await res.Body.transformToByteArray();
  return { buffer: Buffer.from(bytes), contentType: res.ContentType };
}

/**
 * deleteObject(key) -> Promise<void>
 * Best-effort removal (used if we ever hard-delete a submission). Never throws
 * up the stack — a stray object is harmless and shouldn't fail the request.
 */
async function deleteObject(key) {
  try {
    const { DeleteObjectCommand } = require('@aws-sdk/client-s3');
    await client().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
  } catch (err) {
    console.error('R2 deleteObject failed (ignored):', err.message);
  }
}

module.exports = { isR2Enabled, putObject, getObject, deleteObject };
