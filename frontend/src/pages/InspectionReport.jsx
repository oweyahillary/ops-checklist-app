/**
 * pages/InspectionReport.jsx
 *
 * Props: store ({ outletId, name }), date ('YYYY-MM-DD')
 * The FULL report for one store/date: overall + per-section scores, then every
 * item (passed and failed) grouped by category, with comments and viewable
 * photo evidence. Downloadable as a full PDF.
 */

import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchInspectionReport, downloadInspectionReport } from '../api/inspections';
import InspectionPhoto from '../components/InspectionPhoto';
import { scoreClass, triggerDownload, slug } from '../utils/ui';
import { emailInspectionReport } from '../utils/reportEmail';
import { Capacitor } from '@capacitor/core';

const CAN_EMAIL = Capacitor.isNativePlatform();

const LABEL = { opening: 'Opening', shift: 'Shift', closing: 'Closing' };

export default function InspectionReport({ store, date }) {
  const { token } = useAuth();
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchInspectionReport(store.outletId, date, token)
      .then(setReport)
      .finally(() => setLoading(false));
  }, [store.outletId, date, token]);

  async function download() {
    setBusy(true);
    try {
      const blob = await downloadInspectionReport(store.outletId, date, token);
      await triggerDownload(blob, `inspection-${slug(store.name)}-${date}.pdf`);
    } catch {
      /* ignore */
    } finally {
      setBusy(false);
    }
  }

  async function email() {
    setBusy('email');
    try {
      await emailInspectionReport(store, date, token, report && report.overall.pct);
    } catch {
      /* ignore */
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <p className="loading-text">Loading report…</p>;
  if (!report) return <p className="loading-text">No report found for this date.</p>;

  const o = report.overall;

  return (
    <div className="report">
      <div className="report-head">
        <div>
          <h2 className="report-title">{report.outletName}</h2>
          <p className="report-sub">
            {report.date} · overall{' '}
            <span className={`score-pill ${scoreClass(o.pct)}`}>
              {o.passed}/{o.total} ({o.pct}%)
            </span>
          </p>
        </div>
        <div className="report-actions">
        {CAN_EMAIL && (
          <button className="btn-pdf btn-pdf--alt" onClick={email} disabled={!!busy}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <path d="m3.5 6.5 8.5 6.5 8.5-6.5" />
            </svg>
            {busy === 'email' ? 'Preparing…' : 'Email'}
          </button>
        )}
        <button className="btn-pdf" onClick={download} disabled={!!busy}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 3v11m0 0l-4-4m4 4l4-4M5 19h14" />
          </svg>
          {busy === true ? 'Preparing…' : CAN_EMAIL ? 'Share PDF' : 'Download full PDF'}
        </button>
        </div>
      </div>

      {report.sections.map((sec) => (
        <div key={sec.section} className="report-section">
          <div className="report-section-band">
            <span>{LABEL[sec.section] || sec.section}</span>
            <span className={`score-pill on-dark ${scoreClass(sec.score.pct)}`}>
              {sec.score.passed}/{sec.score.total} ({sec.score.pct}%)
            </span>
          </div>

          {sec.groups.map((g) => (
            <div key={g.category} className="report-group">
              <div className="report-group-title">{g.category}</div>
              {g.items.map((it, i) => (
                <div key={i} className={`report-item ${it.flagged ? 'report-item--fail' : ''}`}>
                  <span className={`report-mark ${it.flagged ? 'fail' : 'pass'}`}>
                    {it.flagged ? '✗' : '✓'}
                  </span>
                  <div className="report-item-body">
                    <span className="report-item-label">{it.label}</span>
                    {it.flagged && it.comment && (
                      <p className="report-item-comment">{it.comment}</p>
                    )}
                    {it.photoIds && it.photoIds.length > 0 && (
                      <div className="report-photos">
                        {it.photoIds.map((id) => (
                          <InspectionPhoto key={id} id={id} />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
