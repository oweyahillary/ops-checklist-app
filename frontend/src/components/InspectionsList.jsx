/**
 * components/InspectionsList.jsx
 *
 * Props:
 *   store ({ outletId, name })
 *   onOpenReport (fn(date)) — open a date's full report
 * A store's inspection history: one row per date, score per section, an
 * overall score, and a per-row full-report PDF download. Clicking a row opens
 * that inspection's full report.
 */

import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchInspections, downloadInspectionReport } from '../api/inspections';
import { scoreClass, triggerDownload, slug } from '../utils/ui';
import { emailInspectionReport } from '../utils/reportEmail';
import { Capacitor } from '@capacitor/core';

const CAN_EMAIL = Capacitor.isNativePlatform();

const SECTIONS = ['opening', 'shift', 'closing'];
const LABEL = { opening: 'Opening', shift: 'Shift', closing: 'Closing' };

export default function InspectionsList({ store, onOpenReport }) {
  const { token } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    fetchInspections(store.outletId, token).then(setRows).finally(() => setLoading(false));
  }, [store.outletId, token]);

  async function download(date, e) {
    e.stopPropagation();
    setBusy(date);
    try {
      const blob = await downloadInspectionReport(store.outletId, date, token);
      await triggerDownload(blob, `inspection-${slug(store.name)}-${date}.pdf`);
    } catch {
      /* ignore — the row stays put */
    } finally {
      setBusy(null);
    }
  }

  async function email(r, e) {
    e.stopPropagation();
    setBusy(r.date);
    try {
      await emailInspectionReport(store, r.date, token, r.overall.pct);
    } catch {
      /* ignore */
    } finally {
      setBusy(null);
    }
  }

  if (loading) return <p className="loading-text">Loading inspections…</p>;
  if (rows.length === 0) return <p className="loading-text">No inspections for {store.name} yet.</p>;

  return (
    <div className="insp-table-wrap">
      <table className="insp-table">
        <thead>
          <tr>
            <th>Date</th>
            {SECTIONS.map((s) => (
              <th key={s}>{LABEL[s]}</th>
            ))}
            <th>Overall</th>
            <th aria-label="Download" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.date} className="insp-row" onClick={() => onOpenReport(r.date)}>
              <td className="insp-date">{r.date}</td>
              {SECTIONS.map((s) => {
                const sc = r.sections[s];
                return (
                  <td key={s} className="insp-score">
                    {sc ? (
                      <span className={`score-pill ${scoreClass(sc.pct)}`}>
                        {sc.passed}/{sc.total}
                      </span>
                    ) : (
                      <span className="insp-dash">—</span>
                    )}
                  </td>
                );
              })}
              <td className="insp-score">
                <span className={`score-pill ${scoreClass(r.overall.pct)}`}>{r.overall.pct}%</span>
              </td>
              <td className="insp-actions">
                <button
                  className="btn-pdf btn-pdf--sm"
                  onClick={(e) => download(r.date, e)}
                  disabled={busy === r.date}
                >
                  {busy === r.date ? '…' : 'PDF'}
                </button>
                {CAN_EMAIL && (
                  <button
                    className="btn-pdf btn-pdf--sm btn-pdf--alt"
                    onClick={(e) => email(r, e)}
                    disabled={busy === r.date}
                  >
                    Email
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
