-- Migration: two-way sync with the Android app (phone-first, this server is the hub).
-- Safe to run on an existing database (idempotent). Apply once per environment.
--
--   psql "$DATABASE_URL" -f docs/migrations/2026-12-04_sync.sql
--
-- What it adds (the website and existing API code don't need to change):
--   uuid      on every synced table — the id a row keeps on every device.
--   sync_seq  bumped from one sequence by a trigger on every INSERT/UPDATE, so
--             a phone can ask "what changed since N?" — including edits made on
--             the website.
--   sync_tombstones — a row per hard DELETE, so phones learn about deletions.

CREATE SEQUENCE IF NOT EXISTS sync_seq;

CREATE TABLE IF NOT EXISTS sync_tombstones (
    seq        BIGINT PRIMARY KEY DEFAULT nextval('sync_seq'),
    tbl        TEXT NOT NULL,
    uuid       UUID NOT NULL,
    deleted_at TIMESTAMP DEFAULT NOW()
);
-- Supabase exposes the public schema over its REST API; with RLS on and no
-- policies, only the backend (table owner) can read it — same as the other tables.
ALTER TABLE sync_tombstones ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION sync_bump() RETURNS trigger AS $$
BEGIN
  NEW.sync_seq := nextval('sync_seq');
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION sync_tombstone() RETURNS trigger AS $$
BEGIN
  INSERT INTO sync_tombstones (tbl, uuid) VALUES (TG_TABLE_NAME, OLD.uuid);
  RETURN OLD;
END $$ LANGUAGE plpgsql;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['outlets', 'users', 'checklist_items', 'submissions', 'submission_answers', 'attachments'] LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS uuid UUID NOT NULL DEFAULT gen_random_uuid()', t);
    EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS %I ON %I (uuid)', t || '_uuid_key', t);
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS sync_seq BIGINT', t);
    EXECUTE format('DROP TRIGGER IF EXISTS sync_bump ON %I', t);
    EXECUTE format('CREATE TRIGGER sync_bump BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION sync_bump()', t);
    EXECUTE format('DROP TRIGGER IF EXISTS sync_tombstone ON %I', t);
    EXECUTE format('CREATE TRIGGER sync_tombstone AFTER DELETE ON %I FOR EACH ROW EXECUTE FUNCTION sync_tombstone()', t);
    EXECUTE format('UPDATE %I SET sync_seq = NULL WHERE sync_seq IS NULL', t); -- trigger numbers existing rows
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (sync_seq)', t || '_sync_seq_idx', t);
  END LOOP;
END $$;

-- app_settings is keyed by `key` (no uuid) and never hard-deleted.
ALTER TABLE app_settings ADD COLUMN IF NOT EXISTS sync_seq BIGINT;
DROP TRIGGER IF EXISTS sync_bump ON app_settings;
CREATE TRIGGER sync_bump BEFORE INSERT OR UPDATE ON app_settings FOR EACH ROW EXECUTE FUNCTION sync_bump();
UPDATE app_settings SET sync_seq = NULL WHERE sync_seq IS NULL;
