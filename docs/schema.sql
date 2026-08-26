-- Ops Checklist App — Database Schema (PostgreSQL)
-- v1 scope: Opening / Shift Operation / Closing sections only.
-- Station-based Handover/PM checklists are v2 (see README "Future Modules").

CREATE TABLE outlets (
    id            SERIAL PRIMARY KEY,
    name          VARCHAR(100) NOT NULL,
    active        BOOLEAN NOT NULL DEFAULT TRUE, -- removed stores (soft delete) drop out of the login/submit pickers but keep their history
    manager_email TEXT,                          -- optional; CC'd on the day's report email once all checklists are in
    created_at    TIMESTAMP DEFAULT NOW()
);

CREATE TABLE users (
    id          SERIAL PRIMARY KEY,
    outlet_id   INTEGER REFERENCES outlets(id),       -- null for admins (act on any store)
    name        VARCHAR(100) NOT NULL,
    role        VARCHAR(20) NOT NULL DEFAULT 'staff', -- 'staff' (normal) | 'admin'
    email       TEXT,                                 -- optional; active admins with an email receive the day's report notifications
    pin_hash    VARCHAR(255) NOT NULL,                -- PIN-only login; PIN unique among active users
    active      BOOLEAN NOT NULL DEFAULT TRUE,        -- deactivated users can't log in (soft delete)
    created_at  TIMESTAMP DEFAULT NOW()
);

-- Master list of checklist items, grouped by section.
-- Seeded once from the existing Daily_OPS_checklist.xlsx.
CREATE TABLE checklist_items (
    id          SERIAL PRIMARY KEY,
    section     VARCHAR(20) NOT NULL, -- 'opening' | 'shift' | 'closing'
    label       TEXT NOT NULL,
    sort_order  INTEGER NOT NULL,
    -- The compliant answer for this item. TRUE = "Yes" is good (the default,
    -- true for almost every item). FALSE = "No" is good, for negatively
    -- phrased items where a "Yes" is the problem (e.g. "Cobwebs visible at
    -- lobby area"). An answer is flagged when it differs from this value.
    expected_answer BOOLEAN NOT NULL DEFAULT TRUE,
    -- Display group for the mobile form's accordion (e.g. "Lobby & customer
    -- area"). Assigned by position within the section — see the category
    -- UPDATEs in seed_checklist_items.sql / CATEGORY_RANGES in the extract
    -- script. Items in a group are shown together, groups ordered by their
    -- first item's sort_order.
    category    TEXT,
    -- When TRUE, this question always requires a photo AND a comment, whether
    -- the answer is Yes or No (not just on a flagged answer). Used for items
    -- where evidence is mandatory (e.g. fridge temperatures, oil changes).
    requires_evidence BOOLEAN NOT NULL DEFAULT FALSE,
    active      BOOLEAN DEFAULT TRUE
);

-- One row per checklist run (an outlet doing its opening/shift/closing checklist on a date).
CREATE TABLE submissions (
    id           SERIAL PRIMARY KEY,
    outlet_id    INTEGER REFERENCES outlets(id) NOT NULL,
    section      VARCHAR(20) NOT NULL, -- 'opening' | 'shift' | 'closing'
    submitted_by INTEGER REFERENCES users(id) NOT NULL,
    shift_date   DATE NOT NULL,
    submitted_at TIMESTAMP DEFAULT NOW(),
    UNIQUE (outlet_id, section, shift_date) -- one submission per outlet/section/day
);

-- Individual item answers within a submission.
CREATE TABLE submission_answers (
    id              SERIAL PRIMARY KEY,
    submission_id   INTEGER REFERENCES submissions(id) ON DELETE CASCADE NOT NULL,
    checklist_item_id INTEGER REFERENCES checklist_items(id) NOT NULL,
    answer          BOOLEAN NOT NULL, -- what staff tapped: true = Yes, false = No
    comment         TEXT,
    -- TRUE when `answer` differs from the item's checklist_items.expected_answer
    -- (i.e. the non-compliant answer was given). Set by the app on insert
    -- (models/submission.js) rather than a generated column, because the value
    -- depends on another table (checklist_items) and generated columns can only
    -- reference the same row.
    flagged         BOOLEAN NOT NULL DEFAULT FALSE
);

-- Photo evidence attached to a flagged answer. Bytes live in one of two places
-- depending on how the server is configured (see backend/src/services/storage.js):
--   storage='db' — inline BYTEA in `data`. Zero infra; the self-contained
--                  default for local dev and the pilot.
--   storage='r2' — Cloudflare R2 object storage; `data` is NULL and the bytes
--                  are fetched from `object_key`. Keeps the DB tiny (fits Neon's
--                  free tier) and R2 egress is free.
-- A row is created "orphaned" (submission_answer_id NULL) when a photo is
-- taken during form fill, then linked to its answer when the checklist is
-- submitted. ON DELETE CASCADE removes photos if a submission is deleted.
CREATE TABLE attachments (
    id                   SERIAL PRIMARY KEY,
    submission_answer_id INTEGER REFERENCES submission_answers(id) ON DELETE CASCADE,
    mime_type            VARCHAR(60) NOT NULL,
    byte_size            INTEGER NOT NULL,
    storage              TEXT NOT NULL DEFAULT 'db',  -- 'db' (inline) | 'r2' (object store)
    object_key           TEXT,                        -- R2 object key when storage='r2'
    data                 BYTEA,                       -- inline bytes when storage='db'
    uploaded_by          INTEGER REFERENCES users(id),
    created_at           TIMESTAMP DEFAULT NOW()
);

-- Simple key/value app settings (e.g. require_photo_all).
CREATE TABLE app_settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE INDEX idx_submissions_outlet_date ON submissions(outlet_id, shift_date);
CREATE INDEX idx_answers_flagged ON submission_answers(flagged) WHERE flagged = TRUE;
CREATE INDEX idx_attachments_answer ON attachments(submission_answer_id);
