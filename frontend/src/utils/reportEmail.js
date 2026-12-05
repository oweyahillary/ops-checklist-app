/**
 * utils/reportEmail.js — "Share" and "Email" for an inspection report.
 *
 * Share: the phone's share menu (WhatsApp, Gmail, Drive, Telegram…) with the
 * PDF and a one-line caption. On the website it downloads the PDF.
 *
 * Email:
 * Builds the store/date PDF and opens the phone's email app with it attached,
 * addressed to the store's manager (if one is saved under Manage → Stores),
 * with a subject and a short summary ready. The sender can change anything
 * before pressing Send. On the website it just downloads the PDF.
 */

import { downloadInspectionReport } from '../api/inspections';
import { fetchStoresAdmin } from '../api/stores';
import { emailFile, triggerDownload, slug } from './ui';

async function managerEmail(outletId, token) {
  try {
    const stores = await fetchStoresAdmin(token);
    const s = stores.find((x) => x.id === outletId);
    return s && s.manager_email ? [s.manager_email] : [];
  } catch {
    return []; // staff can't list stores — leave "To" empty
  }
}

/** emailInspectionReport(store {outletId, name}, date, token, overallPct?) */
export async function emailInspectionReport(store, date, token, overallPct) {
  const [blob, to] = await Promise.all([
    downloadInspectionReport(store.outletId, date, token),
    managerEmail(store.outletId, token),
  ]);
  const score = overallPct === undefined || overallPct === null ? '' : ` — overall ${overallPct}%`;
  await emailFile(blob, `inspection-${slug(store.name)}-${date}.pdf`, {
    to,
    subject: `Inspection report: ${store.name}, ${date}${score}`,
    body: `Hi,\n\nAttached is the inspection report for ${store.name} on ${date}${score}.\n\nSent from OPS Checklist.`,
  });
}

function caption(store, date, overallPct) {
  const score = overallPct === undefined || overallPct === null ? '' : ` — overall ${overallPct}%`;
  return `Inspection report: ${store.name}, ${date}${score}`;
}

/** shareInspectionReport(store, date, token, overallPct?) — any app the phone has. */
export async function shareInspectionReport(store, date, token, overallPct) {
  const blob = await downloadInspectionReport(store.outletId, date, token);
  await triggerDownload(blob, `inspection-${slug(store.name)}-${date}.pdf`, caption(store, date, overallPct));
}
