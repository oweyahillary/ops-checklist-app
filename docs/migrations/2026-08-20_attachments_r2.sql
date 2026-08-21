-- Migration: add Cloudflare R2 object-storage support to attachments.
-- Safe to run on an existing database (idempotent). Apply once per environment.
--
--   psql "$DATABASE_URL" -f docs/migrations/2026-08-20_attachments_r2.sql
--
-- Existing rows keep storage='db' and their inline bytes; new uploads go to R2
-- only when the R2_* env vars are set on the API (see services/storage.js).

ALTER TABLE attachments ADD COLUMN IF NOT EXISTS storage    TEXT NOT NULL DEFAULT 'db';
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS object_key TEXT;

-- `data` was NOT NULL when everything lived in-DB; R2-backed rows have no inline
-- bytes, so the column must allow NULL.
ALTER TABLE attachments ALTER COLUMN data DROP NOT NULL;
