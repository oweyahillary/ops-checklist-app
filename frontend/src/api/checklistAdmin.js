/**
 * api/checklistAdmin.js — admin CRUD for checklist questions/categories.
 */

import { apiRequest } from './client';

export function fetchAllItems(token) {
  return apiRequest('/checklist-items', { token });
}
export function createItem(body, token) {
  return apiRequest('/checklist-items', { method: 'POST', body, token });
}
export function updateItem(id, body, token) {
  return apiRequest(`/checklist-items/${id}`, { method: 'PATCH', body, token });
}
export function setItemActive(id, active, token) {
  return apiRequest(`/checklist-items/${id}/active`, { method: 'POST', body: { active }, token });
}
export function moveItem(id, direction, token) {
  return apiRequest(`/checklist-items/${id}/move`, { method: 'POST', body: { direction }, token });
}
export function renameCategory(body, token) {
  return apiRequest('/checklist-items/rename-category', { method: 'POST', body, token });
}
