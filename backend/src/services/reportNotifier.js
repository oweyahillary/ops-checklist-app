/**
 * services/reportNotifier.js
 *
 * Emails the day's report once a store has submitted ALL of its checklists
 * (opening + shift + closing) for a date — not per checklist. Fires exactly
 * once, when the final section lands.
 *
 * Recipients: the email of every ACTIVE admin account that has one set (read
 * live from the users table, so removing/deactivating an admin stops their
 * emails) plus the store's own manager_email, if set. No-ops quietly when email
 * isn't configured or there are no recipients.
 *
 * Env:
 *   APP_URL   (optional)   link to the app included in the email
 */

const { getSubmittedSections, getDayReport } = require('../models/submission');
const { listAdminEmails } = require('../models/user');
const { sendMail } = require('./mailer');

const REQUIRED_SECTIONS = ['opening', 'shift', 'closing'];
const SECTION_LABEL = { opening: 'Opening', shift: 'Shift', closing: 'Closing' };

const esc = (s) =>
  String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/**
 * notifyIfDayComplete(outletId, shiftDate) -> Promise<boolean>
 *   Returns true if the day was complete and an email attempt was made.
 *   Safe to call after every submission — it checks completeness itself.
 */
async function notifyIfDayComplete(outletId, shiftDate) {
  const sections = await getSubmittedSections(outletId, shiftDate);
  const complete = REQUIRED_SECTIONS.every((s) => sections.includes(s));
  if (!complete) return false;
  await sendDayCompleteReport(outletId, shiftDate);
  return true;
}

async function sendDayCompleteReport(outletId, shiftDate) {
  const report = await getDayReport(outletId, shiftDate);
  if (!report.outlet) return;

  const to = [...(await listAdminEmails())];
  if (report.outlet.manager_email) to.push(report.outlet.manager_email);
  const recipients = [...new Set(to.filter(Boolean))]; // de-dupe (admin may also be the manager)
  if (!recipients.length) return; // nobody to notify

  const store = report.outlet.name;
  const flags = report.totalFlags;
  const subject =
    `Daily checklists complete — ${store} — ${shiftDate}` +
    (flags ? ` (${flags} flag${flags > 1 ? 's' : ''})` : ' — all clear');

  const appUrl = process.env.APP_URL || '';

  // ---- plain text ----
  const sectionLines = report.sections
    .map(
      (s) =>
        `  • ${SECTION_LABEL[s.section] || s.section}: ${s.flags} flag${s.flags === 1 ? '' : 's'} of ${s.total} items — by ${s.submittedBy}`
    )
    .join('\n');
  const flagLines = report.flags.length
    ? report.flags
        .map((f) => `  • [${SECTION_LABEL[f.section] || f.section}] ${f.label}${f.comment ? ` — "${f.comment}"` : ''}`)
        .join('\n')
    : '  None — all items compliant.';
  const text =
    `All checklists for ${store} on ${shiftDate} have been submitted.\n\n` +
    `Sections:\n${sectionLines}\n\n` +
    `Flagged items (${flags}):\n${flagLines}\n` +
    (appUrl ? `\nOpen the dashboard: ${appUrl}\n` : '');

  // ---- html ----
  const sectionRows = report.sections
    .map(
      (s) =>
        `<tr><td style="padding:4px 12px 4px 0">${esc(SECTION_LABEL[s.section] || s.section)}</td>` +
        `<td style="padding:4px 12px 4px 0;color:${s.flags ? '#c1121f' : '#1a7f37'}">${s.flags} flag${s.flags === 1 ? '' : 's'}</td>` +
        `<td style="padding:4px 12px 4px 0;color:#666">${s.total} items</td>` +
        `<td style="padding:4px 0;color:#666">by ${esc(s.submittedBy)}</td></tr>`
    )
    .join('');
  const flagItems = report.flags.length
    ? '<ul style="margin:6px 0 0;padding-left:20px">' +
      report.flags
        .map(
          (f) =>
            `<li style="margin:2px 0"><strong>[${esc(SECTION_LABEL[f.section] || f.section)}]</strong> ${esc(f.label)}` +
            (f.comment ? ` — <em>"${esc(f.comment)}"</em>` : '') +
            '</li>'
        )
        .join('') +
      '</ul>'
    : '<p style="margin:6px 0 0;color:#1a7f37">None — all items compliant. 🎉</p>';
  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;color:#111;max-width:640px">` +
    `<h2 style="margin:0 0 4px">Daily checklists complete</h2>` +
    `<p style="margin:0 0 16px;color:#444"><strong>${esc(store)}</strong> — ${esc(shiftDate)}</p>` +
    `<table style="border-collapse:collapse;font-size:14px">${sectionRows}</table>` +
    `<h3 style="margin:18px 0 0">Flagged items (${flags})</h3>${flagItems}` +
    (appUrl
      ? `<p style="margin:20px 0 0"><a href="${esc(appUrl)}" style="background:#111;color:#fff;padding:9px 16px;border-radius:6px;text-decoration:none">Open dashboard</a></p>`
      : '') +
    `</div>`;

  await sendMail({ to: recipients, subject, text, html });
}

module.exports = { notifyIfDayComplete };
