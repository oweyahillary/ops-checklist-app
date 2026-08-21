/**
 * api/stores.js — admin store (outlet) management.
 * Wraps the admin-only /api/outlets endpoints (backend/src/routes/outlets.js).
 */

import { apiRequest } from './client';

/** fetchStoresAdmin(token) -> [{ id, name, active, created_at }] (incl. removed) */
export function fetchStoresAdmin(token) {
  return apiRequest('/outlets', { token });
}
/** createStore({ name }, token) */
export function createStore(body, token) {
  return apiRequest('/outlets', { method: 'POST', body, token });
}
/** updateStore(id, { name }, token) — rename */
export function updateStore(id, body, token) {
  return apiRequest(`/outlets/${id}`, { method: 'PATCH', body, token });
}
/** setStoreActive(id, active, token) — remove (false) / restore (true) */
export function setStoreActive(id, active, token) {
  return apiRequest(`/outlets/${id}/active`, { method: 'POST', body: { active }, token });
}
/** deleteStore(id, token) — permanent hard delete (only allowed when the store has no history) */
export function deleteStore(id, token) {
  return apiRequest(`/outlets/${id}`, { method: 'DELETE', token });
}
