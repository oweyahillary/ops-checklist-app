/**
 * api/users.js — admin user management.
 */

import { apiRequest } from './client';

export function fetchUsers(token) {
  return apiRequest('/users', { token });
}
export function createUser(body, token) {
  return apiRequest('/users', { method: 'POST', body, token });
}
export function updateUser(id, body, token) {
  return apiRequest(`/users/${id}`, { method: 'PATCH', body, token });
}
export function setUserActive(id, active, token) {
  return apiRequest(`/users/${id}/active`, { method: 'POST', body: { active }, token });
}
