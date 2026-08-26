/**
 * services/mailer.js
 *
 * Thin wrapper around Nodemailer, configured entirely from env so it stays
 * dormant until credentials are set (same pattern as services/storage.js for
 * R2). If SMTP isn't configured, sendMail() just logs and returns false, so
 * callers can fire-and-forget without guarding.
 *
 * Env:
 *   SMTP_HOST                 e.g. smtp.gmail.com
 *   SMTP_PORT                 465 (implicit TLS, default) or 587 (STARTTLS)
 *   SMTP_USER                 the login / sending address
 *   SMTP_PASS                 password — for Gmail, a 16-char App Password
 *   MAIL_FROM   (optional)    From header; defaults to SMTP_USER
 *
 * Gmail: SMTP_HOST=smtp.gmail.com, SMTP_PORT=465, SMTP_USER=you@gmail.com,
 * SMTP_PASS=<app password> (requires 2-Step Verification enabled on the
 * account, then create an App Password).
 */

let transporter = null;

/** isMailConfigured() -> boolean — true once the SMTP env vars are present. */
function isMailConfigured() {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransport() {
  if (!isMailConfigured()) return null;
  if (!transporter) {
    const nodemailer = require('nodemailer'); // lazy: only loaded when actually sending
    const port = Number(process.env.SMTP_PORT) || 465;
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465, // 465 = implicit TLS; 587 = STARTTLS (secure:false)
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporter;
}

/**
 * sendMail({ to, subject, text, html }) -> Promise<boolean>
 *   `to` may be a string or an array. Returns false (and logs) when email
 *   isn't configured or there are no recipients — never throws for those.
 */
async function sendMail({ to, subject, text, html }) {
  const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean);
  if (!recipients.length) return false;

  const t = getTransport();
  if (!t) {
    console.warn(`[mailer] SMTP not configured — skipping email: "${subject}"`);
    return false;
  }

  await t.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to: recipients.join(', '),
    subject,
    text,
    html,
  });
  console.log(`[mailer] sent "${subject}" to ${recipients.length} recipient(s)`);
  return true;
}

module.exports = { isMailConfigured, sendMail };
