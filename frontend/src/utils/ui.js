/**
 * utils/ui.js — small shared UI helpers.
 */

/** scoreClass(pct) -> '' | 'good' | 'warn' | 'bad' for colour-coding scores. */
export function scoreClass(pct) {
  if (pct === null || pct === undefined) return '';
  if (pct >= 90) return 'good';
  if (pct >= 70) return 'warn';
  return 'bad';
}

/** triggerDownload(blob, filename) — save a Blob to the user's device. */
export function triggerDownload(blob, filename) {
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
