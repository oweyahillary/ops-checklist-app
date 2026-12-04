/**
 * app.js
 *
 * Express app entry point. Wires together everything built in modules
 * 2 and 3: CORS + JSON parsing -> /api/auth and /api/submissions routers
 * -> error handler last.
 *
 * Run with: npm start (or npm run dev for auto-reload via nodemon)
 * Requires DB_* and JWT_SECRET set — see nocommit/.env (template at
 * backend/.env.example).
 */

require('dotenv').config({ path: '../nocommit/.env' });

const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/auth');
const submissionsRoutes = require('./routes/submissions');
const attachmentsRoutes = require('./routes/attachments');
const inspectionsRoutes = require('./routes/inspections');
const checklistAdminRoutes = require('./routes/checklistAdmin');
const usersRoutes = require('./routes/users');
const outletsRoutes = require('./routes/outlets');
const settingsRoutes = require('./routes/settings');
const syncRoutes = require('./routes/sync');
const { errorHandler } = require('./middleware/errorHandler');

const app = express();
const PORT = process.env.PORT || 4000;

// CORS: in production, lock to the frontend origin(s) via CORS_ORIGIN
// (comma-separated, e.g. "https://ops.vercel.app"). Left unset locally, we
// stay permissive so Vite on :5173 and the preview pane just work.
const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
// The Android app (Capacitor WebView) calls /api/sync from these origins.
const appOrigins = ['https://localhost', 'capacitor://localhost', 'http://localhost'];
app.use(cors(allowedOrigins.length ? { origin: [...allowedOrigins, ...appOrigins] } : undefined));
// Sync pushes carry photos, so it gets a bigger body limit — mounted before the
// default 100 kB JSON parser below.
app.use('/api/sync', express.json({ limit: '25mb' }), syncRoutes);
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.use('/api/auth', authRoutes);
app.use('/api/submissions', submissionsRoutes);
app.use('/api/attachments', attachmentsRoutes);
app.use('/api/inspections', inspectionsRoutes);
app.use('/api/checklist-items', checklistAdminRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/outlets', outletsRoutes);
app.use('/api/settings', settingsRoutes);

// --- Serve the built React frontend (single-origin deploy) -----------------
// The Render build step compiles ../frontend into ../frontend/dist; serving it
// here means the whole app (UI + API) lives on ONE URL — no separate frontend
// host and no CORS. Guarded by existsSync so local API-only dev still boots
// (there the UI runs on Vite :5173, which proxies /api back to this server —
// see frontend/vite.config.js).
const distDir = path.join(__dirname, '..', '..', 'frontend', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  // SPA fallback: any non-API GET returns index.html so client-side routing works.
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Must be mounted last — Express recognizes it as an error handler by arity.
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`ops-checklist backend listening on port ${PORT}`);
});
