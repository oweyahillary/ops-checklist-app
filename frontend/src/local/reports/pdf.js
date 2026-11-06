/**
 * local/reports/pdf.js — pdfkit set up for the browser/WebView.
 * pdfkit's browser build needs its standard fonts registered explicitly.
 */

import PDFDocument, { registerStdFonts } from 'pdfkit';
import { toBlob } from 'pdfkit/output';
import Helvetica from 'pdfkit/standard-fonts/Helvetica';
import HelveticaBold from 'pdfkit/standard-fonts/HelveticaBold';

registerStdFonts(Helvetica, HelveticaBold);

export function newDoc(options) {
  return new PDFDocument(options);
}

export { toBlob };
