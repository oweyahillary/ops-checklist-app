/**
 * api/settings.js — app settings (e.g. require_photo_all).
 */

import { apiRequest } from './client';

export function fetchSettings(token) {
  return apiRequest('/settings', { token });
}
export function updateSettings(body, token) {
  return apiRequest('/settings', { method: 'PATCH', body, token });
}
