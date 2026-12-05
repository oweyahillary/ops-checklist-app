/**
 * local/router.js — the backend's REST API, answered on the device.
 *
 * localRequest(method, path, { body, token }) accepts exactly the paths the
 * frontend sends to the Express server (backend/src/routes/*) and runs the
 * same validation, role checks and model calls against the on-device database.
 * So the api/*.js modules — and every screen — work unchanged in both modes;
 * api/client.js picks local vs remote (see src/config.js).
 *
 * Errors are thrown with `.status` and `.data = { error }`, the same shape
 * apiRequest throws for an HTTP error, so callers' 401/404/409 branches work.
 *
 * Differences from the server, by design:
 *   - Tokens are unsigned (the data never leaves the phone; there's no secret
 *     to protect it with). They carry { id, outletId, role, exp } like the JWT.
 *   - No report email (no mail server on a phone) — reports are shared as PDFs.
 *   - /setup/* bootstraps a fresh install (first admin + first store).
 */

import { listOutlets, listOutletsAdmin, getOutletById, getOutletByName, createOutlet, updateOutlet, setOutletActive, countOutletSubmissions, deleteOutlet } from './models/outlet.js';
import { listUsersByOutlet, findByPin, listUsers, createUser, updateUser, resetPin, setUserActive } from './models/user.js';
import { listItemsBySection, listAllItems, createItem, updateItem, setItemActive, moveItem, renameCategory } from './models/checklistItem.js';
import { createSubmission, getSubmission, listSubmissionsForDate, listFlaggedAnswers } from './models/submission.js';
import { listOutletsSummary, listInspectionsForOutlet, getInspectionReport } from './models/inspection.js';
import { getInsights, listFlags } from './models/insights.js';
import { getSettings, setSetting } from './models/settings.js';
import { createAttachment, getAttachment } from './models/attachment.js';
import { getPool } from './db.js';

const SECTIONS = ['opening', 'shift', 'closing'];
const ROLES = ['admin', 'staff'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN_TTL_S = 12 * 60 * 60; // one shift, same as the server
const MAX_PHOTO_BYTES = 6 * 1024 * 1024;

// --- helpers ----------------------------------------------------------------

function fail(status, error) {
  const err = new Error(error);
  err.status = status;
  err.data = { error };
  return err;
}

const b64url = (s) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function makeToken(user) {
  const payload = { id: user.id, outletId: user.outlet_id, role: user.role, exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_S };
  return `local.${b64url(JSON.stringify(payload))}.device`;
}

function readToken(token) {
  if (!token) throw fail(401, 'Missing auth token');
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (!payload.exp || Date.now() / 1000 >= payload.exp) throw new Error('expired');
    return payload;
  } catch {
    throw fail(401, 'Invalid or expired token');
  }
}

function readEmail(raw, label) {
  const v = (raw || '').trim();
  if (!v) return null;
  if (!EMAIL_RE.test(v)) throw fail(400, `${label} is not a valid email address`);
  return v;
}

/** Local calendar date (the server used UTC; on a phone the shop's date matters). */
export function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Mimic the network: plain JSON out (Dates → ISO strings, no shared refs). */
function asJson(value) {
  return value === undefined ? null : JSON.parse(JSON.stringify(value, (k, v) => (typeof v === 'bigint' ? Number(v) : v)));
}

// --- route table --------------------------------------------------------------
// [method, pattern, access, handler(ctx)]; access: null = public, 'auth',
// or an array of roles. First match wins (order mirrors the Express routers).

// Who logs in on this phone, most recent first (login tries them first).
const RECENT_KEY = 'ops_recent_logins';
function recentLogins() {
  try {
    const ids = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}
function rememberLogin(id) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...recentLogins().filter((x) => x !== id)].slice(0, 12)));
  } catch {
    /* ignore */
  }
}

// Guessing PINs: after 5 wrong ones in a row, logins pause for 30 s (then
// 60 s, 120 s… up to 15 min). Kept in localStorage so restarting doesn't reset it.
const PIN_FAILS_KEY = 'ops_pin_failures';
function readFails() {
  try {
    return JSON.parse(localStorage.getItem(PIN_FAILS_KEY) || 'null') || { n: 0, until: 0 };
  } catch {
    return { n: 0, until: 0 };
  }
}
function pinLockoutSeconds() {
  return Math.max(0, Math.ceil((readFails().until - Date.now()) / 1000));
}
function notePinFailure() {
  const f = readFails();
  f.n += 1;
  if (f.n >= 5) f.until = Date.now() + Math.min(15 * 60, 30 * 2 ** (f.n - 5)) * 1000;
  try {
    localStorage.setItem(PIN_FAILS_KEY, JSON.stringify(f));
  } catch {
    /* ignore */
  }
}
function clearPinFailures() {
  try {
    localStorage.removeItem(PIN_FAILS_KEY);
  } catch {
    /* ignore */
  }
}

const ADMIN = ['admin'];
const MGR = ['manager', 'admin'];

const routes = [
  // setup (fresh install)
  ['GET', '/setup/status', null, async () => {
    const { rows } = await getPool().query('SELECT count(*)::int AS n FROM users');
    return { needsSetup: rows[0].n === 0 };
  }],
  ['POST', '/setup', null, async ({ body }) => {
    const { rows } = await getPool().query('SELECT count(*)::int AS n FROM users');
    if (rows[0].n > 0) throw fail(409, 'This device is already set up');
    const name = (body.name || '').trim();
    const storeName = (body.storeName || '').trim();
    if (!name) throw fail(400, 'Your name is required');
    if (!/^\d{4}$/.test(String(body.pin || ''))) throw fail(400, 'PIN must be 4 digits');
    if (!storeName) throw fail(400, 'Store name is required');
    if (!(await getOutletByName(storeName))) await createOutlet(storeName, null);
    const user = await createUser({ outletId: null, name, role: 'admin', pin: String(body.pin), email: null });
    return { token: makeToken(user), user: { id: user.id, name: user.name, role: user.role, outletId: user.outlet_id } };
  }],

  // auth
  ['GET', '/auth/outlets', null, () => listOutlets()],
  ['GET', '/auth/outlets/:outletId/users', null, ({ params }) => listUsersByOutlet(Number(params.outletId))],
  ['POST', '/auth/login', null, async ({ body }) => {
    if (!body.pin) throw fail(400, 'pin is required');
    const wait = pinLockoutSeconds();
    if (wait > 0) throw fail(429, `Too many wrong PINs — try again in ${wait} s`);
    const user = await findByPin(String(body.pin), recentLogins());
    if (!user) {
      notePinFailure();
      throw fail(401, 'Invalid PIN');
    }
    clearPinFailures();
    rememberLogin(user.id);
    return { token: makeToken(user), user: { id: user.id, name: user.name, role: user.role, outletId: user.outlet_id } };
  }],

  // submissions
  ['GET', '/submissions/checklist-items/:section', 'auth', ({ params }) => {
    if (!SECTIONS.includes(params.section)) throw fail(400, 'Invalid section');
    return listItemsBySection(params.section);
  }],
  ['POST', '/submissions', 'auth', async ({ body, user }) => {
    const { outletId, section, shiftDate, answers } = body;
    if (!SECTIONS.includes(section)) throw fail(400, 'Invalid section');
    if (!shiftDate) throw fail(400, 'shiftDate is required');
    if (!outletId || !(await getOutletById(Number(outletId)))) throw fail(400, 'A valid outletId (store) is required');
    try {
      return await createSubmission({ outletId: Number(outletId), section, submittedBy: user.id, shiftDate, answers });
    } catch (err) {
      if (err.message === 'DUPLICATE_SUBMISSION') throw fail(409, 'Already submitted for this outlet/section/date');
      if (err.message === 'INVALID_ITEMS' || err.message === 'EMPTY_ANSWERS') throw fail(400, err.message);
      throw err;
    }
  }],
  ['GET', '/submissions/mine/:section/:shiftDate', 'auth', async ({ params, user }) => {
    const s = await getSubmission(user.outletId, params.section, params.shiftDate);
    if (!s) throw fail(404, 'No submission found');
    return s;
  }],
  ['GET', '/submissions/outlet/:outletId/:section/:shiftDate', MGR, async ({ params }) => {
    const s = await getSubmission(Number(params.outletId), params.section, params.shiftDate);
    if (!s) throw fail(404, 'No submission found');
    return s;
  }],
  ['GET', '/submissions/today', MGR, ({ query }) => listSubmissionsForDate(query.date || todayLocal())],
  ['GET', '/submissions/flagged', MGR, ({ query }) =>
    listFlaggedAnswers({ outletId: query.outletId ? Number(query.outletId) : undefined, dateFrom: query.dateFrom, dateTo: query.dateTo })],
  ['GET', '/submissions/report.pdf', MGR, async ({ query }) => {
    const { dateFrom, dateTo } = query;
    const rows = await listFlaggedAnswers({ outletId: query.outletId ? Number(query.outletId) : undefined, dateFrom, dateTo });
    const rangeLabel = dateFrom || dateTo ? `Dates: ${dateFrom || '…'} to ${dateTo || '…'}` : 'All dates';
    const { streamFlaggedReport } = await import('./reports/flaggedReportPdf.js');
    return streamFlaggedReport({ rows, rangeLabel });
  }],

  // attachments
  ['POST', '/attachments', 'auth', async ({ body, user }) => {
    const blob = body;
    if (!(blob instanceof Blob)) throw fail(400, 'No photo provided.');
    if (blob.type && !/^image\//.test(blob.type)) throw fail(400, 'That file isn’t an image.');
    if (blob.size > MAX_PHOTO_BYTES) throw fail(400, 'Photo is too large (max 6 MB).');
    return createAttachment({ blob, mimeType: blob.type, uploadedBy: user.id });
  }],
  ['GET', '/attachments/:id', 'auth', async ({ params }) => {
    const att = await getAttachment(Number(params.id));
    if (!att) throw fail(404, 'Not found');
    return new Blob([att.data], { type: att.mimeType });
  }],

  // inspections
  ['GET', '/inspections/outlets', MGR, () => listOutletsSummary()],
  ['GET', '/inspections/insights', MGR, ({ query }) => getInsights(query.days ? Number(query.days) : null, query.outletId ? Number(query.outletId) : null)],
  ['GET', '/inspections/flags', MGR, ({ query }) => listFlags(query)],
  ['GET', '/inspections/:outletId/:date/report.pdf', MGR, async ({ params }) => {
    const report = await getInspectionReport(Number(params.outletId), params.date);
    if (!report) throw fail(404, 'No inspection for that store/date');
    const { streamInspectionReport } = await import('./reports/inspectionReportPdf.js');
    return streamInspectionReport(report);
  }],
  ['GET', '/inspections/:outletId/:date', MGR, async ({ params }) => {
    const report = await getInspectionReport(Number(params.outletId), params.date);
    if (!report) throw fail(404, 'No inspection for that store/date');
    return report;
  }],
  ['GET', '/inspections/:outletId', MGR, ({ params }) => listInspectionsForOutlet(Number(params.outletId))],

  // checklist admin
  ['GET', '/checklist-items', ADMIN, () => listAllItems()],
  ['POST', '/checklist-items', ADMIN, ({ body }) => {
    const { section, category, label, expectedAnswer, requiresEvidence } = body;
    if (!SECTIONS.includes(section)) throw fail(400, 'Invalid section');
    if (!label || !label.trim()) throw fail(400, 'Question text is required');
    return createItem({
      section,
      category: category && category.trim() ? category.trim() : null,
      label: label.trim(),
      expectedAnswer: expectedAnswer !== false,
      requiresEvidence: !!requiresEvidence,
    });
  }],
  ['POST', '/checklist-items/rename-category', ADMIN, ({ body }) => {
    const { section, from, to } = body;
    if (!SECTIONS.includes(section)) throw fail(400, 'Invalid section');
    if (!from || !to || !to.trim()) throw fail(400, 'from and to are required');
    return renameCategory(section, from, to.trim());
  }],
  ['PATCH', '/checklist-items/:id', ADMIN, async ({ params, body }) => {
    const { label, category, expectedAnswer, requiresEvidence } = body;
    if (!label || !label.trim()) throw fail(400, 'Question text is required');
    const item = await updateItem(Number(params.id), {
      label: label.trim(),
      category: category && category.trim() ? category.trim() : null,
      expectedAnswer: expectedAnswer !== false,
      requiresEvidence: !!requiresEvidence,
    });
    if (!item) throw fail(404, 'Not found');
    return item;
  }],
  ['POST', '/checklist-items/:id/active', ADMIN, async ({ params, body }) => {
    const item = await setItemActive(Number(params.id), !!body.active);
    if (!item) throw fail(404, 'Not found');
    return item;
  }],
  ['POST', '/checklist-items/:id/move', ADMIN, async ({ params, body }) => {
    const r = await moveItem(Number(params.id), body.direction === 'up' ? 'up' : 'down');
    if (!r) throw fail(404, 'Not found');
    return r;
  }],

  // users
  ['GET', '/users', ADMIN, () => listUsers()],
  ['POST', '/users', ADMIN, async ({ body }) => {
    const { name, role, pin } = body;
    if (!name || !name.trim()) throw fail(400, 'Name is required');
    if (!ROLES.includes(role)) throw fail(400, 'Role must be admin or staff');
    if (!pin || !/^\d{4}$/.test(String(pin))) throw fail(400, 'PIN must be 4 digits');
    const email = readEmail(body.email, 'Email');
    if (await findByPin(String(pin))) throw fail(409, 'That PIN is already in use');
    return createUser({ outletId: null, name: name.trim(), role, pin: String(pin), email });
  }],
  ['PATCH', '/users/:id', ADMIN, async ({ params, body }) => {
    const id = Number(params.id);
    const { name, role, pin } = body;
    if (!name || !name.trim()) throw fail(400, 'Name is required');
    if (!ROLES.includes(role)) throw fail(400, 'Role must be admin or staff');
    const email = readEmail(body.email, 'Email');
    if (pin !== undefined && pin !== '' && pin !== null) {
      if (!/^\d{4}$/.test(String(pin))) throw fail(400, 'PIN must be 4 digits');
      const existing = await findByPin(String(pin));
      if (existing && existing.id !== id) throw fail(409, 'That PIN is already in use');
      await resetPin(id, String(pin));
    }
    const user = await updateUser(id, { name: name.trim(), role, email });
    if (!user) throw fail(404, 'Not found');
    return user;
  }],
  ['POST', '/users/:id/active', ADMIN, async ({ params, body, user: me }) => {
    if (!body.active && Number(params.id) === me.id) throw fail(400, 'You can’t deactivate your own login');
    const user = await setUserActive(Number(params.id), !!body.active);
    if (!user) throw fail(404, 'Not found');
    return user;
  }],

  // stores
  ['GET', '/outlets', ADMIN, () => listOutletsAdmin()],
  ['POST', '/outlets', ADMIN, async ({ body }) => {
    const name = (body.name || '').trim();
    if (!name) throw fail(400, 'Store name is required');
    const email = readEmail(body.managerEmail, 'Manager email');
    if (await getOutletByName(name)) throw fail(409, 'A store with that name already exists');
    return createOutlet(name, email);
  }],
  ['PATCH', '/outlets/:id', ADMIN, async ({ params, body }) => {
    const id = Number(params.id);
    const name = (body.name || '').trim();
    if (!name) throw fail(400, 'Store name is required');
    const email = readEmail(body.managerEmail, 'Manager email');
    const existing = await getOutletByName(name);
    if (existing && existing.id !== id) throw fail(409, 'A store with that name already exists');
    const outlet = await updateOutlet(id, name, email);
    if (!outlet) throw fail(404, 'Not found');
    return outlet;
  }],
  ['POST', '/outlets/:id/active', ADMIN, async ({ params, body }) => {
    const outlet = await setOutletActive(Number(params.id), !!body.active);
    if (!outlet) throw fail(404, 'Not found');
    return outlet;
  }],
  ['DELETE', '/outlets/:id', ADMIN, async ({ params }) => {
    const id = Number(params.id);
    if (!(await getOutletById(id))) throw fail(404, 'Not found');
    if ((await countOutletSubmissions(id)) > 0) {
      throw fail(409, 'This store has inspection history and can’t be deleted. Archive it instead — its history is kept.');
    }
    try {
      await deleteOutlet(id);
    } catch (e) {
      if (e.code === '23503') throw fail(409, 'This store is still referenced elsewhere and can’t be permanently deleted.');
      throw e;
    }
    return { id, deleted: true };
  }],

  // settings
  ['GET', '/settings', 'auth', () => getSettings()],
  ['PATCH', '/settings', ADMIN, async ({ body }) => {
    if (typeof body.require_photo_all === 'boolean') return setSetting('require_photo_all', body.require_photo_all);
    return getSettings();
  }],
];

// Compile '/a/:b/c' patterns once.
const compiled = routes.map(([method, pattern, access, handler]) => {
  const keys = [];
  const re = new RegExp(
    '^' + pattern.replace(/[.]/g, '\\.').replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$'
  );
  return { method, re, keys, access, handler };
});

/**
 * localRequest(method, path, { body, token }) -> Promise<any>
 * Resolves with the JSON-like result (or a Blob for photos/PDFs).
 */
export async function localRequest(method, path, { body, token } = {}) {
  const [pathname, qs = ''] = path.split('?');
  const query = Object.fromEntries(new URLSearchParams(qs));

  for (const r of compiled) {
    if (r.method !== method) continue;
    const m = pathname.match(r.re);
    if (!m) continue;
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));

    let user = null;
    if (r.access) {
      user = readToken(token);
      if (Array.isArray(r.access) && !r.access.includes(user.role)) throw fail(403, 'Insufficient permissions');
    }

    let result;
    try {
      result = await r.handler({ params, query, body: body ?? {}, user });
    } catch (err) {
      if (err.status) throw err;
      console.error(`[local] ${method} ${pathname} failed:`, err);
      throw fail(500, 'Something went wrong on this device');
    }
    return result instanceof Blob ? result : asJson(result);
  }
  throw fail(404, `No local route for ${method} ${pathname}`);
}
