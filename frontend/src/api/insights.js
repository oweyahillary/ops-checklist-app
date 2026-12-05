/**
 * api/insights.js — analytics dashboard + flag drill-down (manager/admin only).
 */

import { apiRequest } from './client';

/**
 * fetchInsights({ days, outletId }, token) -> dashboard payload.
 * days = how many days back, today included (1 = today; null = all time);
 * outletId null = every store.
 */
export function fetchInsights({ days, outletId } = {}, token) {
  const params = new URLSearchParams();
  if (days) params.set('days', days);
  if (outletId) params.set('outletId', outletId);
  const q = params.toString() ? `?${params.toString()}` : '';
  return apiRequest(`/inspections/insights${q}`, { token });
}

/**
 * fetchFlags({ label, outletId, category, days }, token)
 *   -> [{ outletName, section, shiftDate, label, comment, photoIds }]
 * The flagged occurrences behind a chart element.
 */
export function fetchFlags({ label, outletId, category, days } = {}, token) {
  const params = new URLSearchParams();
  if (label) params.set('label', label);
  if (outletId) params.set('outletId', outletId);
  if (category) params.set('category', category);
  if (days) params.set('days', days);
  const q = params.toString() ? `?${params.toString()}` : '';
  return apiRequest(`/inspections/flags${q}`, { token });
}
