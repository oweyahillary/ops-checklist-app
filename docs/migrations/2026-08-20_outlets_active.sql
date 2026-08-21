-- Migration: add soft-delete (active) to outlets, so stores can be "removed"
-- from the admin store manager without losing their inspection history.
-- Safe to run on an existing database (idempotent). Apply once per environment.
--
--   psql "$DATABASE_URL" -f docs/migrations/2026-08-20_outlets_active.sql
--
-- Existing stores default to active=TRUE (unchanged behaviour). Removed stores
-- (active=FALSE) drop out of the login/submit pickers but stay in reports and
-- can be restored from Manage Stores.

ALTER TABLE outlets ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;
