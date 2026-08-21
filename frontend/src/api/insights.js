/**
 * api/insights.js — analytics dashboard + flag drill-down (manager/admin only).
 */

import { apiRequest } from './client';

/** fetchInsights(days, token) -> dashboard payload. days null = all time. */
export function fetchInsights(days, token) {
  const q = days ? `?days=${days}` : '';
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
