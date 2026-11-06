/**
 * api/admin.js
 *
 * Wraps the manager/admin-only endpoints from
 * backend/src/routes/submissions.js. Calling these as a 'staff' role user
 * will get a 403 from the backend — the frontend also hides the Dashboard
 * tab for that role (see App.jsx), this is just the second line of
 * defense, not the only one.
 */

import { apiRequest } from './client';
import { reportUnauthorized } from './session';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

/**
 * fetchTodayStatus(date, token) -> Promise<[{outletId, outletName, section, submittedAt, flaggedCount}]>
 * date: 'YYYY-MM-DD', optional — backend defaults to today if omitted.
 */
export function fetchTodayStatus(date, token) {
  const query = date ? `?date=${date}` : '';
  return apiRequest(`/submissions/today${query}`, { token });
}

/**
 * fetchFlaggedAnswers({ outletId, dateFrom, dateTo }, token)
 *   -> Promise<[{outletName, section, shiftDate, label, comment, submittedAt}]>
 * All filter params optional — omit outletId to see every outlet (admin);
 * a manager UI could pass their own outlet's id to scope the view.
 */
export function fetchFlaggedAnswers({ outletId, dateFrom, dateTo } = {}, token) {
  const params = new URLSearchParams();
  if (outletId) params.set('outletId', outletId);
  if (dateFrom) params.set('dateFrom', dateFrom);
  if (dateTo) params.set('dateTo', dateTo);
  const query = params.toString() ? `?${params.toString()}` : '';
  return apiRequest(`/submissions/flagged${query}`, { token });
}

/**
 * downloadFlaggedReport({ outletId, dateFrom, dateTo }, token) -> Promise<Blob>
 * Fetches the PDF with the auth header (a plain link can't send it), returning
 * a Blob the caller turns into a download.
 */
export async function downloadFlaggedReport({ outletId, dateFrom, dateTo } = {}, token) {
  const params = new URLSearchParams();
  if (outletId) params.set('outletId', outletId);
  if (dateFrom) params.set('dateFrom', dateFrom);
  if (dateTo) params.set('dateTo', dateTo);
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${BASE_URL}/submissions/report.pdf${query}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) reportUnauthorized();
  if (!res.ok) throw new Error('Could not generate the report');
  return res.blob();
}
