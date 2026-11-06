/**
 * local/reports/ — ported from backend/src/reports/; returns a PDF Blob instead of streaming.
 * reports/inspectionReportPdf.js
 *
 * Streams a FULL inspection report as a PDF laid out as a TABLE — one row per
 * item with columns: Category · Question · Answer · Comment · Photo. Every
 * item is included (passed and failed); failed rows are tinted, photos are
 * embedded in the Photo cell. Grouped under a band per section with its score.
 */

import { newDoc, toBlob } from './pdf.js';
import { getAttachment } from '../models/attachment.js';

const INK = '#1b1a17';
const MUTED = '#7a7469';
const BODY = '#4a4640';
const LINE = '#cbc6ba';
const EMBER = '#e5622d';
const PASS = '#1e8a5b';
const FAIL = '#d8433a';
const FAILBG = '#fbecea';

const SECTION_LABEL = { opening: 'Opening', shift: 'Shift', closing: 'Closing' };

async function streamInspectionReport(report) {
  const doc = newDoc({ size: 'A4', margin: 40 });
  const out = toBlob(doc);

  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;
  const bottom = doc.page.height - doc.page.margins.bottom;
  const fullW = right - left;

  const cols = [
    { title: 'Category', w: 86 },
    { title: 'Question', w: 150 },
    { title: 'Answer', w: 46 },
    { title: 'Comment', w: 118 },
  ];
  cols.push({ title: 'Photo', w: fullW - cols.reduce((s, c) => s + c.w, 0) });
  const xoff = [];
  let cx = left;
  for (const c of cols) {
    xoff.push(cx);
    cx += c.w;
  }

  // Title
  doc.fillColor(INK).fontSize(18).text(`${report.outletName} — inspection report`, left, doc.y);
  doc.moveDown(0.2);
  const o = report.overall;
  doc
    .fillColor(MUTED)
    .fontSize(10)
    .text(`${report.date}  ·  overall ${o.passed}/${o.total} (${o.pct}%)  ·  generated ${new Date().toLocaleString()}`);
  doc.moveDown(0.7);

  const drawHeaderRow = () => {
    const y = doc.y;
    const h = 20;
    doc.rect(left, y, fullW, h).fill(INK);
    doc.fillColor('#ffffff').fontSize(8);
    cols.forEach((c, i) => doc.text(c.title.toUpperCase(), xoff[i] + 5, y + 6, { width: c.w - 8 }));
    doc.y = y + h;
  };

  for (const section of report.sections) {
    if (doc.y > bottom - 70) doc.addPage();

    // Section band
    const by = doc.y;
    const bh = 22;
    doc.rect(left, by, fullW, bh).fill(EMBER);
    doc
      .fillColor('#ffffff')
      .fontSize(11)
      .text(
        `${(SECTION_LABEL[section.section] || section.section).toUpperCase()}    ${section.score.passed}/${section.score.total}  (${section.score.pct}%)`,
        left + 6,
        by + 6
      );
    doc.y = by + bh;
    drawHeaderRow();

    for (const group of section.groups) {
      let firstOfCat = true;
      for (const item of group.items) {
        const ids = (item.photoIds || []).slice(0, 2);
        const imgs = [];
        for (const id of ids) {
          const a = await getAttachment(id);
          if (a) imgs.push(a);
        }

        doc.fontSize(9);
        const itemH = doc.heightOfString(item.label, { width: cols[1].w - 10 });
        const commentH = item.comment ? doc.heightOfString(item.comment, { width: cols[3].w - 10 }) : 0;
        const catH = firstOfCat ? doc.heightOfString(group.category, { width: cols[0].w - 10 }) : 0;
        const photoH = imgs.length ? 42 : 0;
        const rowH = Math.max(itemH, commentH, catH, photoH, 14) + 10;

        if (doc.y + rowH > bottom) {
          doc.addPage();
          drawHeaderRow();
        }

        const y = doc.y;
        if (item.flagged) doc.rect(left, y, fullW, rowH).fill(FAILBG);

        // grid lines
        doc.strokeColor(LINE).lineWidth(0.5);
        doc.moveTo(left, y).lineTo(right, y).stroke();
        doc.moveTo(left, y + rowH).lineTo(right, y + rowH).stroke();
        for (let i = 0; i <= cols.length; i++) {
          const gx = i < cols.length ? xoff[i] : right;
          doc.moveTo(gx, y).lineTo(gx, y + rowH).stroke();
        }

        const ty = y + 5;
        doc.fontSize(9);
        if (firstOfCat) doc.fillColor(MUTED).text(group.category, xoff[0] + 5, ty, { width: cols[0].w - 10 });
        doc.fillColor(INK).text(item.label, xoff[1] + 5, ty, { width: cols[1].w - 10 });
        doc
          .fillColor(item.flagged ? FAIL : PASS)
          .text(item.answer ? 'Yes' : 'No', xoff[2] + 5, ty, { width: cols[2].w - 10 });
        if (item.comment) doc.fillColor(BODY).text(item.comment, xoff[3] + 5, ty, { width: cols[3].w - 10 });

        if (imgs.length) {
          let px = xoff[4] + 5;
          const py = y + 5;
          for (const a of imgs) {
            try {
              doc.image(a.data, px, py, { fit: [38, 38] });
              px += 42;
            } catch {
              /* unsupported image — skip */
            }
          }
        }

        doc.y = y + rowH;
        firstOfCat = false;
      }
    }
    doc.moveDown(0.6);
  }

  doc.end();
  return out;
}

export { streamInspectionReport };
