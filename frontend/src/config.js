/**
 * config.js — where the app's data lives.
 *
 *   'local'  — everything on this device (PGlite + photo files). No server,
 *              works offline. This is the Android app: its builds run Vite
 *              with `--mode android` (npm run android:apk / dev:android).
 *   'remote' — talk to the Express API (backend/). The default for a plain
 *              `vite build`, so the hosted web deploy (Render today, Azure
 *              later) keeps working unchanged. Point it elsewhere with
 *              VITE_API_BASE_URL=https://<your-api>/api.
 *
 * VITE_DATA_MODE=local|remote overrides either default.
 */

const explicit = import.meta.env.VITE_DATA_MODE;
export const DATA_MODE =
  explicit === 'local' || explicit === 'remote' ? explicit : import.meta.env.MODE === 'android' ? 'local' : 'remote';
export const IS_LOCAL = DATA_MODE === 'local';
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

// Local mode can sync with a server (local/sync.js). This is the address
// suggested when an admin connects a phone; they can type another.
export const SYNC_SERVER_URL = import.meta.env.VITE_SYNC_SERVER_URL || 'https://ops-checklist-app-22oc.onrender.com';

// Built into the Android app (frontend/.env.android.local, never committed) so
// a fresh install links itself to SYNC_SERVER_URL with no PIN. Empty = no auto-link.
export const SYNC_ENROLL_KEY = import.meta.env.VITE_SYNC_ENROLL_KEY || '';
