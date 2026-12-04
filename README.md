# Ops Checklist App

Digital replacement for the multi-outlet Daily OPS checklist (Opening Duties,
Shift Operation, Closing Duties). Staff fill out Yes/No + comment per item on
mobile; failed ("No") items auto-flag for manager review. Admin dashboard
shows cross-outlet status and recurring issues.

## Scope (v1)

- Multi-outlet, PIN-based staff login (no email/password — fast floor use)
- Opening / Shift Operation / Closing checklist submission
- Auto-flagging of "No" answers
- Basic admin view: today's status per outlet, flagged items list

**Not in v1** (see "Future Modules"): station-based Handover/PM duty
checklists from Sheet2 of the original workbook, photo attachments, trend
analytics.

## Stack

- **Backend:** Node.js / Express, PostgreSQL (photos stored in-DB via `multer`; PDF via `pdfkit`)
- **Frontend:** React (mobile-first), "Line Check" visual direction
- **Auth:** PIN-based, role = staff | manager | admin

## Folder Structure

```
ops-checklist-app/
├── README.md                  ← this file — contract between modules
├── .gitignore                  ← excludes nocommit/, node_modules, .env
├── nocommit/                   ← anything that must never reach GitHub
│   └── README.md               ← explains the folder; real contents stay untracked
├── docs/
│   ├── schema.sql               ← full DB schema, source of truth for tables
│   └── seed_checklist_items.sql ← generated checklist_items seed (96 rows)
├── scripts/
│   └── extract_checklist_items.py ← one-off: xlsx → seed SQL (re-run if the checklist changes)
├── backend/
│   └── src/
│       ├── config/             ← DB connection, env config
│       ├── models/             ← DB query functions per table
│       ├── middleware/         ← auth/PIN check, error handling
│       └── routes/             ← Express route handlers (API endpoints)
└── frontend/
    └── src/
        ├── api/                ← fetch wrappers calling backend routes
        ├── components/         ← reusable UI (ChecklistItem, FlagBadge, etc.)
        └── pages/               ← screens (Login, ChecklistForm, AdminDashboard)
```

**`nocommit/`** — drop credentials, real `.env` files, exported data dumps,
or anything outlet/client-sensitive here. It's listed in `.gitignore`, so it
never gets staged or pushed even by accident.

## Build Plan (module by module)

Each module gets its own session. This README is updated with each
function's name/params/return/purpose at the end of every session, so no
actual code needs to be re-shared between sessions — just this file.

| # | Module | Est. hours | Status |
|---|--------|-----------|--------|
| 1 | DB schema + seed checklist_items from the xlsx | 3–4 | ✅ Done |
| 2 | Backend: auth (PIN login) + outlet/user models | 4–5 | ✅ Done |
| 3 | Backend: submissions API (create, get by outlet/date, flagging) | 5–6 | ✅ Done |
| 4 | Frontend: login + checklist form (mobile-first) | 8–10 | ✅ Done |
| 5 | Frontend: admin dashboard (today's status, flagged items) | 6–8 | ✅ Done |
| 6 | Deploy + end-to-end test across 2+ outlets | 4–6 | ✅ Done |

**Total estimate: ~30–39 hours.**

At a realistic part-time pace (evenings/weekends around your Vivo work),
that's roughly **2–3 weeks** to a working v1 you can pilot at one or two
outlets before rolling out to the rest. Full-time focused, it could
compress to **under a week**.

## Future Modules (v2+)

- Station-based Handover/PM duty checklists (Sheet2 of original workbook)
- ~~Photo attachment on flagged items~~ ✅ shipped (module 7) — photos stored in-DB (`attachments`)
- Trend view: which items fail most often, by outlet
- ~~Export submission to Excel/PDF for audit records~~ ✅ PDF shipped (module 7, `pdfkit`); Excel still open

## Functions (updated as built)

### `scripts/extract_checklist_items.py`

**`extract_items(xlsx_path)`**
- Params: `xlsx_path` (str) — path to the source `.xlsx` workbook
- Returns: `list[dict]` — one dict per item: `section` ('opening'|'shift'|'closing'), `label` (str), `sort_order` (int, 1-indexed per section)
- Purpose: Walks the "ops" sheet row by row, switching section on header rows ("OPENING DUTIES" etc.), skipping "Yes/No"/"comment" header rows and blanks, collecting every other non-empty item.

**`write_seed_sql(items, output_path)`**
- Params: `items` (list[dict], output of `extract_items`), `output_path` (str)
- Returns: `None`
- Purpose: Writes one `INSERT INTO checklist_items` statement per item to `output_path`, wrapped in `BEGIN;`/`COMMIT;`. Single quotes in labels are escaped.

**Output:** `docs/seed_checklist_items.sql` — 96 rows (51 opening, 18 shift, 27 closing), generated from `Daily_OPS_checklist.xlsx`. Re-run the script any time the source checklist changes.

### `backend/src/config/db.js`

**`getPool()`** — Params: none. Returns: singleton `pg.Pool`. Purpose: shared DB connection pool, reads creds from env vars (set in `nocommit/.env`, template in `backend/.env.example`).

### `backend/src/models/outlet.js`

- **`listOutlets()`** → `Promise<[{id, name, created_at}]>` — all outlets, for login picker & admin filter.
- **`getOutletById(outletId)`** → `Promise<{id, name, created_at} | null>` — single outlet lookup.
- **`createOutlet(name)`** → `Promise<{id, name, created_at}>` — admin-only, adds a new outlet.

### `backend/src/models/user.js`

- **`hashPin(pin)`** → `Promise<string>` — bcrypt-hashes a raw PIN. Never store/log a raw PIN.
- **`verifyPin(pin, pinHash)`** → `Promise<boolean>` — checks a login attempt against the stored hash.
- **`listUsersByOutlet(outletId)`** → `Promise<[{id, name, role}]>` — staff picker after outlet is chosen. Never includes `pin_hash`.
- **`getUserById(userId)`** → `Promise<{id, outlet_id, name, role, pin_hash} | null>` — internal login lookup; callers must strip `pin_hash` before responding to the client.
- **`createUser({outletId, name, role, pin})`** → `Promise<{id, outlet_id, name, role}>` — admin onboarding of new staff; hashes the PIN before insert.

### `backend/src/middleware/auth.js`

- **`requireAuth(req, res, next)`** — verifies the Bearer JWT, attaches `req.user = {id, outletId, role}`, else 401.
- **`requireRole(...allowedRoles)`** — chain after `requireAuth`; 403 if `req.user.role` isn't in the allowed list. Use for admin/manager-only routes.

### `backend/src/routes/auth.js` (mount at `/api/auth`)

- **`GET /outlets`** → outlet list, for login step 1.
- **`GET /outlets/:outletId/users`** → staff list for that outlet, login step 2.
- **`POST /login`** — body `{userId, pin}` → verifies PIN, returns `{token, user}`. Token expires in 12h (one shift).

**Setup:** `cd backend && npm install`, then copy `.env.example` to `nocommit/.env` and fill in real DB credentials + a `JWT_SECRET`.

### `backend/src/models/checklistItem.js`

- **`listItemsBySection(section)`** → `Promise<[{id, label, sort_order, expectedAnswer, category, requiresEvidence}]>` — active items for a section, in order. What the frontend uses to render the form. `expectedAnswer` is the compliant answer (`true` = "Yes" is good, the default; `false` for negatively phrased items like "Cobwebs visible…" where "Yes" is the problem). `category` is the accordion group the item is shown in. `requiresEvidence` (bool) forces a photo + comment on any answer.
- **`getItemIdsBySection(section)`** → `Promise<Set<number>>` — internal helper, item ids for a section.
- **`getExpectedAnswersBySection(section)`** → `Promise<Map<number, boolean>>` — internal, `itemId → expected_answer`; used by the submission model to decide which answers are flagged.

### `backend/src/models/submission.js`

- **`createSubmission({outletId, section, submittedBy, shiftDate, answers})`** → `Promise<{id, outletId, section, shiftDate, submittedAt, flaggedCount}>`. Validates every answer's item belongs to the section, then writes submission + all answers in one transaction. Each answer is flagged when it differs from the item's `expected_answer` (so negatively phrased items flag on "Yes"). Throws `DUPLICATE_SUBMISSION` (outlet already submitted this section/date), `INVALID_ITEMS`, or `EMPTY_ANSWERS`.
- **`getSubmission(outletId, section, shiftDate)`** → full submission with answers joined to item labels, or `null`.
- **`listSubmissionsForDate(shiftDate)`** → one row per submission that exists for the date, across all outlets, with flagged counts. Diff against the outlet list client-side to see who hasn't submitted.
- **`listFlaggedAnswers({outletId?, dateFrom?, dateTo?})`** → every "No" answer in range, newest first. Basis for a later "recurring issues" report (group by label).

### `backend/src/routes/submissions.js` (mount at `/api/submissions`)

- **`GET /checklist-items/:section`** — items for the form (any logged-in user).
- **`POST /`** — submit a completed checklist. `outletId`/`submittedBy` always come from the auth token, never the request body — staff can only submit as themselves, for their own outlet. 409 on duplicate.
- **`GET /mine/:section/:shiftDate`** — your own outlet's submission.
- **`GET /outlet/:outletId/:section/:shiftDate`** — any outlet's submission (manager/admin only).
- **`GET /today?date=`** — all submissions for a date across outlets (manager/admin only).
- **`GET /flagged?outletId=&dateFrom=&dateTo=`** — flagged answers in range (manager/admin only).

### `backend/src/app.js` (module 6)

Wires up Express: CORS, JSON body parsing, mounts `/api/auth` and `/api/submissions`, plus a `GET /api/health` check. `errorHandler` middleware mounted last catches anything a route didn't already turn into a 4xx response, logs it server-side, returns a generic 500 (no stack traces leaked to the client).

### Frontend (module 4) — stack: Vite + React, no router library (3-screen state machine is enough for v1)

**Design direction:** kitchen-ticket utility aesthetic — dark header, warm-white background, unambiguous green/red Yes/No states, monospace for section labels and progress counters. Large tap targets throughout (this is used mid-shift, often standing).

**`api/client.js`** — `apiRequest(path, {method, body, token})`: shared fetch wrapper, throws `Error` with `.status`/`.data` on non-2xx so callers can branch (401, 409, etc). Reads `VITE_API_BASE_URL` from env.

**`api/auth.js`** — `fetchOutlets()`, `fetchOutletUsers(outletId)`, `login(userId, pin)`. Thin wrappers over `/api/auth/*`.

**`api/submissions.js`** — `fetchChecklistItems(section, token)` (items now include `expectedAnswer`), `submitChecklist({section, shiftDate, answers}, token)`, `fetchMySubmission(section, shiftDate, token)`.

**`context/AuthContext.jsx`** — `AuthProvider` + `useAuth()` hook. Holds `{user, token}`, persisted to `localStorage` (survives a page refresh mid-shift; the JWT itself still expires server-side after 12h).

**`components/OutletPicker.jsx`** — props `{outlets, onSelect}`. Login step 1, grid of tap tiles.

**`components/UserPicker.jsx`** — props `{users, onSelect, onBack}`. Login step 2.

**`components/PinPad.jsx`** — props `{length=4, onSubmit, onBack, error}`. Login step 3, numeric keypad (no text input / autofill).

**`components/SectionPicker.jsx`** — props `{onSelect}`. Post-login choice of opening/shift/closing.

**`components/ChecklistItem.jsx`** — props `{item, value: {answer, comment}, onChange}`. One row: label, Yes/No toggle, comment box that only appears once the *non-compliant* answer is selected (usually "No", but "Yes" for `expectedAnswer:false` items, which also show a hint). That answer turns the row red.

**`components/ChecklistGroup.jsx`** — props `{group, status, isOpen, answers, onToggle, onChange, onNext, nextLabel}`. One collapsible accordion section (e.g. "Lobby & customer area") wrapping its `ChecklistItem`s. Header shows live `answered/total` and a green ✓ when the group is complete; a "Next: …" button jumps to the following group. Breaks long sections (Opening = 51 items) into scannable chunks.

**`pages/Login.jsx`** — props `{onLoggedIn}`. Orchestrates the 3-step login flow, calls `setSession()` on success.

**`pages/ChecklistForm.jsx`** — props `{section, onDone}`. Loads items for the section and renders them grouped into a single-open **accordion** (`ChecklistGroup` per `category`, ordered by first item) with an overall progress bar — so Opening's 51 items aren't one endless scroll. Tracks all answers in local state across groups, computes `isComplete` (every item answered, every *flagged* answer — the one differing from the item's `expectedAnswer` — has a non-empty comment), submits the full batch on tap. Shows a 409-specific message if the section was already submitted today.

**`App.jsx`** — 3-screen state machine (login / section-picker / form), no routing library needed at this scope.

**Setup:** `cd frontend && npm install`, copy `.env.example` to `nocommit/.env.local`, `npm run dev` (needs the backend running — see module 6 for wiring `app.js` up).

### Frontend (module 5) — admin dashboard

Visible only to `manager`/`admin` roles — `App.jsx` shows a "Submit Checklist / Dashboard" tab bar for those roles only (staff never see it). The backend is the real gate (403 on the `/today` and `/flagged` routes for staff); this is just the UI reflecting that.

**`api/admin.js`** — `fetchTodayStatus(date, token)`, `fetchFlaggedAnswers({outletId, dateFrom, dateTo}, token)`. Thin wrappers over the manager/admin-only submission routes.

**`components/StatusGrid.jsx`** — props `{outlets, submissions}`. Outlet × section matrix. Uses the *full* outlet list (not just what's been submitted) so outlets that haven't submitted yet show as "—" instead of silently not appearing — that's the actual point of the view.

**`components/FlaggedList.jsx`** — props `{items}`. Newest-first cards of every "No" answer in range: outlet, section, date, item label, and the staff comment.

**`pages/AdminDashboard.jsx`** — two tabs (Status / Flagged) behind a date picker, defaulting to today. Fetches the outlet list once; re-fetches status or flagged data whenever the tab or date changes.

**`App.jsx` update** — added a `main-nav` tab bar (Submit Checklist / Dashboard) shown only when `user.role` is `manager` or `admin`; added the `DASHBOARD` screen state.

### Module 7 — photo evidence, PDF report, "Line Check" redesign

New deps: `multer` (upload parsing), `pdfkit` (server-side PDF). Photos are
stored **in Postgres** (`attachments.data BYTEA`) so the pilot needs no
filesystem or object store.

**Schema:** new `attachments` table (`id`, `submission_answer_id` FK ON DELETE
CASCADE, `mime_type`, `byte_size`, `data BYTEA`, `uploaded_by`, `created_at`).
A photo is uploaded orphaned during form fill, then linked to its answer when
the checklist is submitted.

**`backend/src/models/attachment.js`**
- **`createAttachment({data, mimeType, byteSize, uploadedBy})`** → `{id}` — stores an uploaded photo, unlinked.
- **`getAttachment(id)`** → `{mimeType, byteSize, data} | null` — bytes to serve back.
- **`linkAttachments(client, answerId, attachmentIds)`** — inside the submit txn, links only still-unlinked rows (can't hijack another submission's photos).

`createSubmission` now accepts `answers[].attachmentIds` and links them; the
flagged/report queries return a `photoIds` array per answer.

**`backend/src/routes/attachments.js`** (mount `/api/attachments`)
- **`POST /`** — multipart field `photo` (image/\*, ≤6 MB) → `201 {id, byteSize}`.
- **`GET /:id`** — serves raw image bytes (any logged-in user).

**`backend/src/reports/flaggedReportPdf.js`** — `streamFlaggedReport(res, {rows, rangeLabel})` streams the flagged-items PDF with photos embedded.
**`GET /api/submissions/report.pdf?outletId=&dateFrom=&dateTo=`** (manager/admin) — downloads it.

**Frontend**
- **`api/attachments.js`** — `uploadPhoto(file, token)` → `{id}`; `fetchPhotoUrl(id, token)` → object URL (an `<img>` can't send the auth header).
- **`utils/image.js`** — `downscaleImage(file)` shrinks a phone photo to ~1280px JPEG before upload.
- **`components/ChecklistItem.jsx`** — flagged items show a photo row (thumbnails, remove) and a **Camera** button; ids ride in `value.photos`.
- **`components/CameraCapture.jsx`** — full-screen camera modal via `getUserMedia` (rear camera on phones). Capture-only, **by design there is no file/gallery input** — evidence must be taken on the spot, not uploaded. Needs a secure context (HTTPS in prod; localhost in dev) and camera permission.
- **`components/FlaggedList.jsx`** — renders photo thumbnails from `photoIds` via an authed `PhotoThumb`.
- **`api/admin.js` `downloadFlaggedReport(...)`** + **`AdminDashboard`** — a **branch filter** (`All branches` / each outlet) scopes the Flagged view and the PDF download; "Download PDF" fetches the blob with auth (filename includes the branch) and triggers the download.

**Design:** `styles.css` restyled to the "Line Check" direction — warm paper
ground, a monospace ticket voice, one ember (`#e5622d`) accent for progress and
primary actions, deeper functional green/red. Direction comp lives at
`nocommit/design-direction.html`.

**Responsive (desktop-first):** `App.jsx` wraps everything in a full-width
header + a centered `.app-container` (max 1200px). The checklist becomes a
two-column layout — a sticky rail (progress ring, group jump-nav, Submit) beside
the accordion; the dashboard gets a horizontal toolbar (tabs + date + Download
PDF) and a flagged-card grid. Below the `900px` breakpoint it collapses to the
single-column phone layout: sticky app header, top progress bar, the accordion,
and a **sticky bottom submit bar** (live count + Submit) that stays reachable
without scrolling past every item.

### Module 8 — store-based inspections + full reports

Reworks the manager/admin dashboard into a drill-down:
**Stores → a store's inspection history → one inspection's full report.**
An "inspection" = one store on one date (its opening/shift/closing together).
"Passed" = an answer that isn't flagged; a section/day score is passed / total.

**`backend/src/models/inspection.js`**
- **`listOutletsSummary()`** → per store: latest inspection date, that day's score, flag count.
- **`listInspectionsForOutlet(outletId)`** → inspection history: one row per date with `{opening, shift, closing}` scores + overall, newest first.
- **`getInspectionReport(outletId, date)`** → the FULL report: every item (passed and failed) grouped by section → category, with comments and `photoIds`, plus per-section and overall scores.

**`backend/src/routes/inspections.js`** (mount `/api/inspections`, manager/admin only)
- `GET /outlets`, `GET /:outletId`, `GET /:outletId/:date`, `GET /:outletId/:date/report.pdf`.
- Handlers wrapped so a query error returns 500 instead of crashing the process.

**`backend/src/reports/inspectionReportPdf.js`** — `streamInspectionReport(res, report)`: full PDF laid out as a **table** — columns Category · Question · Answer · Comment · Photo, one row per item (failed rows tinted, photos embedded in the cell), banded per section with its score.

**Evidence-required items** (`checklist_items.requires_evidence`): when TRUE, a question requires a **photo AND a comment regardless of the Yes/No answer** (not just when flagged). The form (`ChecklistItem`/`ChecklistForm.itemComplete`) shows the comment + camera always and blocks submit until both are present. Marked via `REQUIRES_EVIDENCE` in the extract script (currently: `expiry within range for products in coldrooms`).

**Frontend**
- **`api/inspections.js`** — `fetchStores`, `fetchInspections`, `fetchInspectionReport`, `downloadInspectionReport` (blob).
- **`components/StoresList.jsx`** — store cards (score pill, last date, flags).
- **`components/InspectionsList.jsx`** — history table (date · per-section scores · overall · per-row PDF); click a row → report.
- **`pages/InspectionReport.jsx`** — full report view; every item with ✓/✗, comments, and photo thumbnails; "Download full PDF".
- **`components/InspectionPhoto.jsx`** — authed thumbnail that opens a full-screen **lightbox** to view the image.
- **`utils/ui.js`** — `scoreClass` (good/warn/bad), `triggerDownload`, `slug`.
- **`pages/AdminDashboard.jsx`** — rewritten to orchestrate the three levels with breadcrumbs.

This replaces the earlier flagged-only dashboard as the primary manager view. The
module-7 pieces (`StatusGrid`, `FlaggedList`, flagged PDF, branch filter) remain in
the codebase but are no longer wired into the dashboard — re-add if a cross-outlet
"today's flags" shortcut is wanted.

### Module 9 — PIN-only login, 2 admins, store-centric flow

The app is now **two admin users, PIN-only login** (no outlet/username step —
the PIN alone identifies the user). Both admins can act on any store.

**Auth**
- **`models/user.js` `findByPin(pin)`** → matches a raw PIN against every user's hash (unique PINs, few users).
- **`POST /api/auth/login`** now takes just `{ pin }` → `{ token, user }`; 401 on an unknown PIN. (The old outlet/user picker endpoints remain but are unused.)
- **`Login.jsx`** is just the `PinPad` (its Back button is now optional).

**Submitting for the picked store**
- Since an admin picks a store and submits for it, **`POST /api/submissions` takes `outletId` in the body** (the picked store) — validated against `outlets` — while `submittedBy` still comes from the token. Unexpected errors now return 500 instead of crashing.
- **`api/submissions.js` `submitChecklist`** and **`ChecklistForm`** carry an `outletId`.

**Flow / navigation**
- **`App.jsx`**: PIN login → `StoresList` (cards) → pick a store → **`StoreView`**.
- **`pages/StoreView.jsx`**: a store's home — **"+ Submit checklist"** (→ section → form for that store) and the store's inspection history (→ full report). The old `AdminDashboard` is superseded by `App` + `StoreView`.

**Seed:** `scripts/seed_test_data.js` now creates the two stores (only if none exist) and two admins — **Admin 1 / PIN `1234`**, **Admin 2 / PIN `5678`** (change these). PINs must be unique.

### Module 10 — Insights dashboard

A `manager/admin` analytics dashboard, live off the inspection data.

**`backend/src/models/insights.js` `getInsights()`** → one payload:
- `kpis` — overall compliance %, total flags, inspection count, photos captured
- `trend` — `{ dates, series: [{ store, points[] }] }` (each store's daily overall %)
- `league` — `[{ name, pct }]` overall score per store, best first
- `offenders` — top failed questions `[{ label, fails }]`
- `heatmap` — `{ categories, rows: [{ store, values[] }] }` pass % per store × category

**`GET /api/inspections/insights`** serves it (declared before the `/:outletId` matcher).

**Frontend**
- **`api/insights.js`** `fetchInsights`.
- **`components/TrendChart.jsx`** — hand-rolled inline-SVG multi-line chart (no chart lib): muted grid, sparse date labels, emphasized end point + value.
- **`pages/Insights.jsx`** — KPI tiles, trend + legend, store league (with ▲/▼), worst-offenders bars, category heatmap (reuses the `.score-pill` good/warn/bad colours).
- **`App.jsx`** — an **Insights / Stores** tab bar at the logged-in landing (defaults to Insights); picking a store still opens `StoreView`.

**Dashboard interactions** (`getInsights(days)` + `listFlags(filters)`):
- **Date range** — a 7d / 30d / All control filters every panel (`?days=`).
- **Today's status strip** — per store, which of opening/shift/closing are submitted today (green / ember-with-flag-count / grey), from `todayStatus` (uses `CURRENT_DATE`).
- **Drill-downs** — clicking a worst-offender bar or a heatmap cell opens `FlagsDrill`, listing the flagged occurrences behind it (`GET /api/inspections/flags?label=|outletId=|category=|days=`), with comments and photos.

**Demo data:** `backend/scripts/seed_demo_inspections.js` seeds ~2 weeks of inspections across both stores so the charts have trends/heatmaps to show (`--wipe` to remove). Mockup that guided the build: `nocommit/dashboard-mockup.html`.

### Module 11 — checklist + user management, roles

Two roles now: **admin** (full access) and **staff / "normal"** (can only submit
checklists — no dashboard or settings). `App.jsx` shows the Insights / Stores /
Checklist / Users tabs to admins; a normal user goes straight to the store →
submit flow (`StoreView` hides inspections via `canReview={isAdmin}`, and
`StoresList` falls back to plain outlet names when the scored summary 403s).

**Checklist management** (`checklist_items` CRUD, admin only)
- `models/checklistItem.js`: `listAllItems`, `createItem`, `updateItem`, `setItemActive` (soft delete — keeps historical answers valid), `moveItem` (reorder within a section).
- `routes/checklistAdmin.js` at `/api/checklist-items`: `GET /`, `POST /`, `PATCH /:id`, `POST /:id/active`, `POST /:id/move`.
- `pages/ManageChecklist.jsx`: grouped list with add/edit modal (section, category with a datalist, question text, compliant answer, evidence toggle), reorder, remove/restore.

**User management** (admin only)
- `users.active` column added (deactivated users can't log in). `models/user.js`: `findByPin` now filters active, plus `listUsers`, `setUserActive`.
- `routes/users.js` at `/api/users`: `GET /`, `POST /` (name, role, unique 4-digit PIN → 409 if taken), `POST /:id/active`.
- `pages/ManageUsers.jsx`: list + add form (role = Admin / Normal).

All admin routes are guarded with `requireRole('admin')` (staff get 403, verified).
Seed also has a sample **Test Staff** user (PIN `4321`) to try the normal-user flow.

### Module 12 — category rename + installable PWA

- **Category rename** — `POST /api/checklist-items/rename-category` ({section, from, to}) renames a category across a section; a "rename" link on each category in `ManageChecklist`. (Reordering already exists via the ↑/↓ buttons; drag-to-reorder is a possible later add.)
- **PWA / mobile app** — the web app is now installable on a phone home screen (app icon, standalone window, offline shell):
  - `frontend/public/manifest.webmanifest` (name, icons, `display: standalone`, theme `#1b1a17`), `public/icon.svg`, and `public/sw.js` (network-first so dev HMR still works, cache fallback for offline).
  - `index.html` carries the manifest link, theme-color, apple-touch + `apple-mobile-web-app-*` metas, and `viewport-fit=cover`; `main.jsx` registers the SW.
  - Install: Android Chrome → "Add to Home screen" / install prompt; iOS Safari → Share → "Add to Home Screen". Needs HTTPS in production (localhost is fine in dev). A **native** app would be a separate React Native/Flutter build — the PWA reuses this exact code.

### Module 13 — edit/reset PIN, photos on every answer

- **Edit user / reset PIN** — `PATCH /api/users/:id` ({name, role, pin?}); an "Edit / PIN" action on each user opens a modal (name, role, and a *New PIN — leave blank to keep* field). A changed PIN is validated 4-digit + unique (409). `models/user.js`: `updateUser`, `resetPin`.
- **Camera on every answer** — the photo control now appears on **any answered item** (Yes or No), not just flagged ones; photos are optional there (no comment forced). `ChecklistItem` shows the camera when `answered`, keeps photos across answer changes.
- **Require a photo on every question** — a global setting (`app_settings.require_photo_all`, `models/settings.js`, `GET`/`PATCH /api/settings`) with an admin toggle in the Checklist manager. When ON, `ChecklistForm.itemComplete` blocks submit until every item has a photo (the "Photo needed: …" hint lists what's missing). **Default OFF** — turn it on if you want photos mandatory everywhere (note: that's a photo per item, e.g. 51 for Opening).

## Testing locally (module 6)

**1. Start Postgres** (or point `nocommit/.env` at an existing instance):
```
docker compose up -d
```

**2. Create `nocommit/.env`** — copy `backend/.env.example`, fill in:
```
DB_HOST=localhost
DB_PORT=5432
DB_NAME=ops_checklist
DB_USER=ops_checklist
DB_PASSWORD=local_dev_only
JWT_SECRET=<any random string>
```
(matches the `docker-compose.yml` credentials above if you used that)

**3. Apply the schema and seed the checklist items:**
```
psql -h localhost -U ops_checklist -d ops_checklist -f docs/schema.sql
psql -h localhost -U ops_checklist -d ops_checklist -f docs/seed_checklist_items.sql
```

**4. Install deps and seed test outlets/users:**
```
cd backend && npm install
node scripts/seed_test_data.js
```
This creates two outlets (Westlands, CBD) and 4 test users — staff at each outlet, plus a manager and admin at Westlands. **PIN for every test user is `1234`.**

**5. Start the backend:**
```
npm run dev
```
Check `http://localhost:4000/api/health` returns `{"status":"ok"}`.

**6. Start the frontend** (separate terminal):
```
cd frontend && npm install
cp .env.example nocommit/.env.local   # adjust if backend isn't on :4000
npm run dev
```

**7. Test the flow across outlets:**
- Log in as a Westlands staff member → submit the Opening checklist → mark at least one item "No" with a comment.
- Log in as the CBD staff member → submit their own Opening checklist.
- Log in as the admin/manager (Westlands) → Dashboard → Status tab: confirm both outlets show ✓ for Opening, with the flagged count visible for Westlands. → Flagged tab: confirm the "No" answer and comment appear.
- Try submitting the same outlet/section/date twice → should get the "already submitted" message (backend 409).

## Cloud + mobile app (APK)

**Full step-by-step runbook: [`docs/DEPLOY.md`](docs/DEPLOY.md).** The chosen stack:

| Piece | Service | Role |
|---|---|---|
| Frontend | **Vercel** | React PWA (installable / APK-able) over HTTPS |
| API | **Render** | Node/Express (`render.yaml` blueprint at repo root) |
| Database | **Neon** | Postgres — metadata only, stays tiny |
| Photos | **Cloudflare R2** | object storage, 10 GB free + free egress |

How the pieces are already wired in code:
- `config/db.js` auto-uses `DATABASE_URL` (SSL) in the cloud, `DB_*` locally.
- Photo storage is env-switched (`services/storage.js`): set the four `R2_*` vars → photos go to R2 and only the object key is kept in Postgres; leave them unset → bytes stay inline in Postgres (the local default). Either way the API serves photos privately behind the JWT — no public URLs.
- CORS locks to `CORS_ORIGIN` (your Vercel URL) in prod, stays open locally.
- Frontend calls `VITE_API_BASE_URL` (baked at build time) → your Render `/api`.

**APK — built. See "Module 9 — Android app (local-first)" below.**

**Needs you (external accounts — can't be done from this repo):** a cloud host + the
deploy, an Android **signing key** (`keytool`) to build the APK, and — only for Play
Store — a Google Play developer account ($25). Sideloading needs none of that.

## Known gaps / next round of improvements

- **Item polarity is data-driven** (`checklist_items.expected_answer`). `Cobwebs visible at lobby area` is marked negative (compliant = "No"). The ambiguous `check pest activity in restaurant` was reworded to `no pest activity in restaurant` (compliant = "Yes") via `LABEL_OVERRIDES` in `scripts/extract_checklist_items.py`. Add future inverted items to `NEGATIVE_POLARITY`, and awkward wording to `LABEL_OVERRIDES`, so re-seeds stay correct.
- Dates (`shift_date`) are returned as `'YYYY-MM-DD'` strings (DATE type parser in `config/db.js`) to avoid a timezone off-by-one — what you submit reads back identically.
- No password/PIN reset flow — resetting currently means re-running `createUser` or a DB update by hand.
- `seed_test_data.js` is throwaway fixtures, not a real outlet-onboarding flow — that'd be a good next module if more outlets get added regularly.
- Production deploy is configured (Vercel + Render + Neon + Cloudflare R2) — see [`docs/DEPLOY.md`](docs/DEPLOY.md). Photos are env-switched between Postgres (local) and R2 (cloud).
- Sheet2's station-based Handover/PM duty checklists remain v2, not built.

### Module 9 — Android app (local-first, no server)

The React frontend is packaged as a native Android app with **Capacitor**
(`frontend/android/`, app id `com.beryl.opschecklist`). In the app, **all data
lives on the phone**: no server, no database bill, works offline.

**How it works: one switch, same screens.** `src/config.js` picks the data mode:
- `local`: used by `vite --mode android` (all `android:*` scripts). `api/client.js`
  sends every request to `src/local/router.js`, which answers the *same REST
  paths* as the Express backend, with the same validation and role checks,
  on the device. No screen or `api/*.js` module knows the difference.
- `remote`: the default for a plain `vite build`, so the hosted web deploy keeps
  calling the Express API. Override with `VITE_DATA_MODE`.

**On-device storage**
- `src/local/db.js`: **PGlite** (real PostgreSQL compiled to WASM) persisted in
  the WebView's IndexedDB. It runs `docs/schema.sql` + the checklist seed, so the
  local models in `src/local/models/` are **ports of the backend models with
  identical SQL**. Schema changes go in `LOCAL_MIGRATIONS` (append-only).
- `src/local/photos.js`: photos are files in the app's private storage
  (`@capacitor/filesystem`); `attachments.storage = 'file'`, `object_key` = path.
- `src/local/reports/`: the backend's pdfkit report layouts, returning a Blob.
  On the phone `utils/ui.triggerDownload` opens the **share sheet** (WhatsApp,
  email, Drive) instead of downloading.
- Fresh install → `pages/FirstRunSetup.jsx` creates the first admin (name + PIN)
  and first store. Admins get a **Backup** tab (`pages/DeviceData.jsx`): export
  the DB as `.tar.gz` via the share sheet, or restore one. **Photos are not in
  the backup.**
- Local tokens are unsigned (`local.<payload>.device`, 12h expiry): there's no
  secret on a phone. Anyone holding the unlocked phone can read the data.
- No report email on the phone (no mail server); share PDFs instead.

**Sync with the server (phone-first).** The phone always works from its own
database; once linked it syncs with the backend (today Render + Supabase), which
is the hub shared by every phone and the website.
- Link: first-run setup defaults to **Connect this phone** (admin's server PIN →
  `POST /api/sync/register` → long-lived device token, refused by the normal API).
  Linking **replaces** the phone's data with the server's. Standalone setup is
  still there. Admins see status / Sync now / Disconnect in the **Sync** tab.
- Server: `docs/migrations/2026-12-04_sync.sql` (apply once per DB) adds `uuid` and
  a trigger-maintained `sync_seq` to each synced table, plus `sync_tombstones` for
  deletes; `backend/src/routes/sync.js` serves pull/push/photo. Website edits need
  no code changes to sync — the triggers catch them.
- Phone: local migration v3 adds `dirty_seq` (set by trigger on local edits) and
  `sync_outbox_deleted`; `src/local/sync.js` pushes, then pulls, on start, every
  3 min, on resume, when back online and ~1.5 s after any local change.
- Tables/columns that travel: `docs/sync-spec.json` (both sides read it). Rows match
  by `uuid`; FKs travel as the parent's uuid; timestamps travel as UTC.
- Conflicts: last write to reach the server wins (stores, users, items, settings);
  a phone's unsent edit is never overwritten by a pull. A checklist submitted twice
  for the same store/section/day keeps the first to reach the server; the phone
  drops its copy and says so in the Sync tab.
- Photos: phone photos upload with the checklist; photos from elsewhere download
  the first time they're viewed, then stay on the phone.
- Every linked phone holds all stores' data, including staff PIN hashes (that's
  what makes offline login work).

**Build** (needs JDK 21 + Android SDK 36; `ANDROID_HOME` set):
```
cd frontend
npm run dev:android     # browser preview of the on-device mode
npm run android:apk     # → android/app/build/outputs/apk/debug/app-debug.apk
npm run android:open    # Android Studio (signed release builds: Build > Generate Signed App Bundle/APK)
```
