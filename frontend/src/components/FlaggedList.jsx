/**
 * components/FlaggedList.jsx
 *
 * Props:
 *   items ([{outletName, section, shiftDate, label, comment, submittedAt, photoIds}])
 * Purpose: Renders flagged answers newest-first. Each card shows which
 *          outlet/section/date it came from, the failed item, the staff
 *          comment, and any photo evidence — the list a manager scans to
 *          decide what needs following up.
 */

import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchPhotoUrl } from '../api/attachments';

function PhotoThumb({ id }) {
  const { token } = useAuth();
  const [url, setUrl] = useState(null);

  useEffect(() => {
    let active = true;
    let objectUrl = null;
    fetchPhotoUrl(id, token)
      .then((u) => {
        objectUrl = u;
        if (active) setUrl(u);
        else URL.revokeObjectURL(u);
      })
      .catch(() => {});
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id, token]);

  if (!url) return null;
  return <img src={url} alt="Evidence for flagged item" />;
}

export default function FlaggedList({ items }) {
  if (items.length === 0) {
    return <p className="loading-text">No flagged items in this range.</p>;
  }

  return (
    <div className="flagged-list">
      {items.map((item, i) => (
        <div key={i} className="flagged-card">
          <div className="flagged-card-body">
            <div className="flagged-card-meta">
              <span className="flagged-card-outlet">{item.outletName}</span>
              <span>{item.section} &middot; {item.shiftDate}</span>
            </div>
            <p className="flagged-card-label">{item.label}</p>
            {item.comment && <p className="flagged-card-comment">{item.comment}</p>}
            {item.photoIds && item.photoIds.length > 0 && (
              <div className="flagged-card-photos">
                {item.photoIds.map((id) => (
                  <PhotoThumb key={id} id={id} />
                ))}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
