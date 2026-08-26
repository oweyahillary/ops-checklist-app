-- Migration: add an optional manager email per store. When a store finishes
-- all its checklists for the day, the day's report email is also sent here (in
-- addition to the admin recipients in REPORT_NOTIFY_EMAILS).
-- Safe to run on an existing database (idempotent). Apply once per environment.
--
--   psql "$DATABASE_URL" -f docs/migrations/2026-08-26_outlet_manager_email.sql

ALTER TABLE outlets ADD COLUMN IF NOT EXISTS manager_email TEXT;
