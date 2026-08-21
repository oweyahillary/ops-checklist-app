/**
 * api/submissions.js
 *
 * Wraps the checklist-item and submission endpoints from
 * backend/src/routes/submissions.js. Every call here needs a token —
 * pass it through from AuthContext.
 */

import { apiRequest } from './client';

/** fetchChecklistItems(section, token) -> Promise<[{id, label, sort_order, expectedAnswer}]> */
export function fetchChecklistItems(section, token) {
  return apiRequest(`/submissions/checklist-items/${section}`, { token });
}

/**
 * submitChecklist({ outletId, section, shiftDate, answers }, token)
 *   outletId: the picked store the checklist is being submitted for
 *   answers: [{ checklistItemId, answer, comment?, attachmentIds? }]
 *   Returns: Promise<{id, outletId, section, shiftDate, submittedAt, flaggedCount}>
 *   Throws with status 409 if already submitted for this store/section/date.
 */
export function submitChecklist({ outletId, section, shiftDate, answers }, token) {
  return apiRequest('/submissions', {
    method: 'POST',
    body: { outletId, section, shiftDate, answers },
    token,
  });
}

/**
 * fetchMySubmission(section, shiftDate, token) -> Promise<submission | 404 error>
 * Used to check whether today's checklist for a section is already done,
 * e.g. before showing the form.
 */
export function fetchMySubmission(section, shiftDate, token) {
  return apiRequest(`/submissions/mine/${section}/${shiftDate}`, { token });
}
