/**
 * utils/ui.js — small shared UI helpers.
 */

import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/**
 * shareFile(blob, filename, text?) — native share sheet for a generated file
 * (WhatsApp, Gmail, Drive, Telegram… whatever the phone has). `text` becomes
 * the message/caption in apps that take one.
 */
export async function shareFile(blob, filename, text) {
  const { uri } = await Filesystem.writeFile({
    path: filename,
    data: await blobToBase64(blob),
    directory: Directory.Cache,
  });
  try {
    await Share.share({ title: filename, files: [uri], ...(text ? { text } : {}) });
  } catch (err) {
    // Closing the share sheet without picking an app isn't an error.
    if (!/cancel/i.test(String(err && err.message))) throw err;
  }
}

/** scoreClass(pct) -> '' | 'good' | 'warn' | 'bad' for colour-coding scores. */
export function scoreClass(pct) {
  if (pct === null || pct === undefined) return '';
  if (pct >= 90) return 'good';
  if (pct >= 70) return 'warn';
  return 'bad';
}

/**
 * triggerDownload(blob, filename) — save a Blob to the user's device.
 * In the Android app a download link does nothing, so the file is written to
 * the app's cache and handed to the share sheet (WhatsApp, email, Drive…).
 */
export async function triggerDownload(blob, filename, text) {
  if (Capacitor.isNativePlatform()) {
    await shareFile(blob, filename, text);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** slug(name) — filename-safe outlet name. */
export function slug(name) {
  return name.replace(/\s+/g, '-').toLowerCase();
}

/**
 * emailFile(blob, filename, { to, subject, body }) — open the phone's email
 * app with a new message and the file already attached. Only true email apps
 * are offered (Gmail, Outlook…), not WhatsApp. If the phone has no email app,
 * or this isn't the Android app, it falls back to triggerDownload.
 */
export async function emailFile(blob, filename, { to = [], subject = '', body = '' } = {}) {
  if (!Capacitor.isNativePlatform()) {
    await triggerDownload(blob, filename);
    return;
  }
  const { EmailComposer } = await import('capacitor-email-composer');
  try {
    await EmailComposer.open({
      to: to.filter(Boolean),
      subject,
      body,
      attachments: [{ type: 'base64', path: await blobToBase64(blob), name: filename }],
    });
  } catch {
    await shareFile(blob, filename, body); // no email app — let them pick something else
  }
}
