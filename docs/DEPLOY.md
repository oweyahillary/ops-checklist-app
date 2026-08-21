# Deploying the Ops Checklist App

The app is split across four free services. You wire them in this order:

```
  Phone / laptop
        │  https
        ▼
   Vercel  ──────►  Render  ──────►  Neon (Postgres)   ← metadata (tiny)
 (React PWA)      (Node/Express      └─────────────────
                   API)      ──────►  Cloudflare R2     ← photo bytes
                                      └─────────────────
```

- **Neon** holds the database (users, stores, checklists, answers) — no photos, so it stays tiny.
- **Cloudflare R2** holds the photo files. The API streams them privately behind the login (no public URLs).
- **Render** runs the API.
- **Vercel** serves the React frontend (also installable as a mobile app / APK).

> **Order matters:** Database → R2 → API → Frontend → CORS → test. Do it top to bottom.

---

## 0. Push the code to GitHub

Render and Vercel both deploy from a GitHub repo. From the project root:

```bash
git init
git add .
git commit -m "Ops checklist app"
```

Then create a repo on GitHub and push it. `nocommit/` (your local secrets) is already gitignored — confirm it's **not** in the commit before pushing.

You'll need free accounts on: **Neon**, **Render**, **Cloudflare**, **Vercel**.

---

## 1. Neon — the database

1. Go to **neon.tech** → **New Project** (pick a region near your outlets).
2. Copy the **connection string** it gives you — this is your `DATABASE_URL` (looks like `postgresql://user:pass@ep-xxx.neon.tech/dbname?sslmode=require`).
3. **Create the tables and seed the checklist.** Easiest: open Neon's **SQL Editor** and paste-and-run, in this order:
   - the full contents of [`docs/schema.sql`](schema.sql)
   - then the full contents of [`docs/seed_checklist_items.sql`](seed_checklist_items.sql)

   *(Or, if you have `psql` locally: `psql "PASTE_DATABASE_URL" -f docs/schema.sql` then `... -f docs/seed_checklist_items.sql`.)*
4. **Seed the two stores + two admins.** From `backend/`:

   ```bash
   # bash
   cd backend
   DATABASE_URL="PASTE_DATABASE_URL" node scripts/seed_test_data.js
   ```
   ```powershell
   # PowerShell
   cd backend
   $env:DATABASE_URL="PASTE_DATABASE_URL"; node scripts/seed_test_data.js
   ```

   This prints the two admin PINs (default **1234** and **5678**). To change them, edit the PINs at the top of `backend/scripts/seed_test_data.js` before running.

   > Do **not** run `seed_demo_inspections.js` on the real database — that's fake demo data.

---

## 2. Cloudflare R2 — photo storage

1. Cloudflare dashboard → **R2** → **Create bucket** → name it **`ops-checklist-photos`**.
2. Note your **Account ID** (shown on the R2 overview page / account home).
3. **R2** → **Manage R2 API Tokens** → **Create API Token**:
   - Permission: **Object Read & Write**
   - Scope it to the `ops-checklist-photos` bucket.
   - Create, then copy the **Access Key ID** and **Secret Access Key** (the secret is shown **once**).

You now have four values for Render:

| Env var | Value |
|---|---|
| `R2_ACCOUNT_ID` | your Cloudflare account ID |
| `R2_ACCESS_KEY_ID` | from the token |
| `R2_SECRET_ACCESS_KEY` | from the token |
| `R2_BUCKET` | `ops-checklist-photos` |

> No public bucket or custom domain needed — the API fetches photos and serves them behind the JWT, so evidence photos are never publicly reachable.

---

## 3. Render — the API

1. **render.com** → **New** → **Blueprint** → connect your GitHub repo. Render reads [`render.yaml`](../render.yaml) and proposes the **`ops-checklist-api`** web service (free plan).
2. Approve it. Then open the service → **Environment** and fill the values marked "set manually":
   - `DATABASE_URL` = your Neon string (step 1)
   - `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` = step 2
   - `CORS_ORIGIN` = leave blank for now (you set it in step 5)
   - `JWT_SECRET` = leave it (auto-generated)
3. Deploy. When it's live, copy the URL, e.g. `https://ops-checklist-api.onrender.com`.
4. Verify: open `https://<your-api>/api/health` → should return `{"status":"ok"}`.

> **Free Render sleeps** after ~15 min idle; the first request after that takes ~30–50s to wake. Fine for a pilot; upgrade to the $7/mo plan to keep it always-on.

---

## 4. Vercel — the frontend

1. **vercel.com** → **Add New… → Project** → import the same repo.
2. **Set Root Directory = `frontend`** (important — the app lives in a subfolder).
3. Framework preset **Vite** is auto-detected (build `npm run build`, output `dist` — already pinned in `frontend/vercel.json`).
4. **Environment Variables** → add:
   - `VITE_API_BASE_URL` = `https://<your-render-api>/api`  ← **include the `/api` suffix**
5. Deploy. Copy the Vercel URL, e.g. `https://ops-checklist.vercel.app`.

> `VITE_API_BASE_URL` is baked in **at build time** — if you change it later, redeploy the Vercel project.

---

## 5. Wire CORS (connect the two)

1. Back on **Render** → `ops-checklist-api` → **Environment**:
   - `CORS_ORIGIN` = your exact Vercel URL, e.g. `https://ops-checklist.vercel.app` (no trailing slash).
2. Save → Render redeploys. Now only your frontend can call the API.

---

## 6. Smoke test

1. Open the Vercel URL on your phone and laptop.
2. Log in with PIN **1234** → pick a store.
3. Fill a checklist, take a photo on an item, **Submit**.
4. In Cloudflare **R2 → the bucket**, you should see `photos/2026/08/....jpg` appear.
5. As admin: **Stores → a store → an inspection → download the full PDF** — the photo should render in it.

If all of that works, you're live.

---

## 7. Install as an app / build an APK

- **Install the PWA now:** open the Vercel URL in Chrome (Android) or Safari (iOS) → **Install app / Add to Home Screen**. It gets its own icon, opens full-screen, and works over flaky networks.
- **Real signed APK** (for Play Store or sideloading): go to **pwabuilder.com**, paste your Vercel URL → **Android package** → download. It wraps the PWA (Trusted Web Activity) into a signed `.apk`/`.aab`. This works because you now have HTTPS + a manifest + a service worker.
- If you later need native device APIs, **Capacitor** can wrap the same `frontend/` into a native shell.

---

## Free-tier limits (what you're working with)

| Service | Free tier | Notes for this app |
|---|---|---|
| Neon | ~0.5 GB storage | Metadata only now → effectively unlimited for this use. |
| Cloudflare R2 | 10 GB storage + **free egress** | ~60,000+ downscaled photos; serving costs nothing. |
| Render | Web service sleeps after 15 min idle | ~30–50s cold start; $7/mo to stay warm. |
| Vercel | Generous static hosting | More than enough for the frontend. |

---

## Notes & gotchas

- **Change admin PINs after launch:** log in as admin → **Users** → Reset PIN.
- **DB created before 2026-08-20?** Also run the one-off migration:
  `psql "$DATABASE_URL" -f docs/migrations/2026-08-20_attachments_r2.sql`.
  A fresh `schema.sql` already includes those columns, so new Neon DBs don't need it.
- **Want to keep photos in Postgres** instead of R2 (not recommended on Neon free): just leave all four `R2_*` vars unset on Render — the API automatically falls back to storing bytes in the database.
