/**
 * api/inspections.js
 *
 * Wraps the store-based inspection endpoints (manager/admin only):
 * stores summary, a store's inspection history, a full report, and the
 * full-report PDF download.
 */

import { apiRequest } from './client';
import { reportUnauthorized } from './session';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

/** fetchStores(token) -> [{ outletId, name, lastDate, passed, total, pct, flags }] */
export function fetchStores(token) {
  return apiRequest('/inspections/outlets', { token });
}

/** fetchInspections(outletId, token) -> [{ date, sections, overall }] newest first */
export function fetchInspections(outletId, token) {
  return apiRequest(`/inspections/${outletId}`, { token });
}

/** fetchInspectionReport(outletId, date, token) -> full report object */
export function fetchInspectionReport(outletId, date, token) {
  return apiRequest(`/inspections/${outletId}/${date}`, { token });
}

/** downloadInspectionReport(outletId, date, token) -> Promise<Blob> (full PDF) */
export async function downloadInspectionReport(outletId, date, token) {
  const res = await fetch(`${BASE_URL}/inspections/${outletId}/${date}/report.pdf`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) reportUnauthorized();
  if (!res.ok) throw new Error('Could not generate the report');
  return res.blob();
}
