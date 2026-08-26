-- Migration: add an optional email per user. Active admins with an email set
-- receive the day's report once a store finishes all its checklists. Storing it
-- on the account means removing/deactivating an admin also stops their emails.
-- Safe to run on an existing database (idempotent). Apply once per environment.
--
--   psql "$DATABASE_URL" -f docs/migrations/2026-08-26_user_email.sql

ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT;
