/**
 * local/reports/ — ported from backend/src/reports/; returns a PDF Blob instead of streaming.
 * reports/flaggedReportPdf.js
 *
 * Streams a "flagged items" report as a PDF to an HTTP response, using pdfkit.
 * Mirrors the manager dashboard's Flagged view — one entry per flagged answer
 * with its outlet/section/date, the item, the staff comment, and any photo
 * evidence embedded inline. Photos are pulled from the attachments table.
 */

import { newDoc, toBlob } from './pdf.js';
import { getAttachment } from '../models/attachment.js';

const INK = '#1b1a17';
const MUTED = '#7a7469';
const BODY = '#4a4640';
const EMBER = '#e5622d';
const LINE = '#e7e2d7';

/**
 * streamFlaggedReport({ rows, rangeLabel }) -> Promise<Blob>
 *   rows       — output of models/submission.listFlaggedAnswers()
 *   rangeLabel — human string describing the date filter
 */
async function streamFlaggedReport({ rows, rangeLabel }) {
  const doc = newDoc({ size: 'A4', margin: 50 });
  const out = toBlob(doc);

  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;
  const bottom = doc.page.height - doc.page.margins.bottom;

  doc.fillColor(INK).fontSize(20).text('Ops Checklist — flagged items');
  doc.moveDown(0.3);
  doc
    .fillColor(MUTED)
    .fontSize(10)
    .text(rangeLabel)
    .text(
      `${rows.length} flagged ${rows.length === 1 ? 'item' : 'items'} · generated ${new Date().toLocaleString()}`
    );
  doc.moveDown(1);

  if (rows.length === 0) {
    doc.fillColor(INK).fontSize(12).text('No flagged items in this range.');
    doc.end();
    return out;
  }

  for (const r of rows) {
    if (doc.y > bottom - 130) doc.addPage();

    doc.moveTo(left, doc.y).lineTo(right, doc.y).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.moveDown(0.5);

    doc
      .fillColor(EMBER)
      .fontSize(9)
      .text(`${r.outletName} · ${r.section} · ${r.shiftDate}`.toUpperCase());
    doc.moveDown(0.15);
    doc.fillColor(INK).fontSize(13).text(r.label);
    if (r.comment) {
      doc.moveDown(0.15);
      doc.fillColor(BODY).fontSize(11).text(r.comment);
    }

    const ids = (r.photoIds || []).slice(0, 4);
    if (ids.length) {
      doc.moveDown(0.4);
      const size = 96;
      const gap = 8;
      if (doc.y > bottom - size) doc.addPage();
      let x = left;
      const y = doc.y;
      for (const id of ids) {
        const att = await getAttachment(id);
        if (!att) continue;
        try {
          doc.image(att.data, x, y, { fit: [size, size] });
          x += size + gap;
        } catch {
          /* unsupported image format — skip it, keep the report going */
        }
      }
      doc.y = y + size;
    }

    doc.moveDown(0.9);
  }

  doc.end();
  return out;
}

export { streamFlaggedReport };
