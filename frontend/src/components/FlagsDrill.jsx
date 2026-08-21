/**
 * components/FlagsDrill.jsx
 *
 * Props: title (string), filters ({label?, outletId?, category?, days?}), onClose
 * A modal that lists the flagged occurrences behind a clicked chart element —
 * where a question failed, or what failed in a store's category.
 */

import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchFlags } from '../api/insights';
import InspectionPhoto from './InspectionPhoto';

export default function FlagsDrill({ title, filters, onClose }) {
  const { token } = useAuth();
  const [rows, setRows] = useState(null);

  useEffect(() => {
    fetchFlags(filters, token).then(setRows).catch(() => setRows([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="drill-overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div className="drill-modal" onClick={(e) => e.stopPropagation()}>
        <div className="drill-head">
          <h3 className="drill-title">{title}</h3>
          <button type="button" className="drill-close" onClick={onClose} aria-label="Close">×</button>
        </div>

        {rows === null && <p className="loading-text">Loading…</p>}
        {rows && rows.length === 0 && <p className="loading-text">No flags in this range.</p>}

        {rows && rows.length > 0 && (
          <>
            <p className="drill-count">{rows.length} occurrence{rows.length > 1 ? 's' : ''}</p>
            <div className="flagged-list">
              {rows.map((r, i) => (
                <div key={i} className="flagged-card">
                  <div className="flagged-card-body">
                    <div className="flagged-card-meta">
                      <span className="flagged-card-outlet">{r.outletName}</span>
                      <span>{r.section} &middot; {r.shiftDate}</span>
                    </div>
                    <p className="flagged-card-label">{r.label}</p>
                    {r.comment && <p className="flagged-card-comment">{r.comment}</p>}
                    {r.photoIds && r.photoIds.length > 0 && (
                      <div className="flagged-card-photos">
                        {r.photoIds.map((id) => (
                          <InspectionPhoto key={id} id={id} />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
