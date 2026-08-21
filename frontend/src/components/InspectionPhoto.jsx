/**
 * components/InspectionPhoto.jsx
 *
 * Props: id (attachment id)
 * A photo thumbnail that loads the image with the auth header (an <img src>
 * can't send it) and, on click, opens a full-screen lightbox to view it.
 */

import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchPhotoUrl } from '../api/attachments';

export default function InspectionPhoto({ id }) {
  const { token } = useAuth();
  const [url, setUrl] = useState(null);
  const [open, setOpen] = useState(false);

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

  if (!url) return <div className="insp-thumb insp-thumb--loading" />;

  return (
    <>
      <button type="button" className="insp-thumb" onClick={() => setOpen(true)} aria-label="View photo">
        <img src={url} alt="Inspection evidence" />
      </button>
      {open && (
        <div className="lightbox" onClick={() => setOpen(false)} role="dialog" aria-modal="true">
          <img src={url} alt="Inspection evidence" className="lightbox-img" />
          <button type="button" className="lightbox-close" aria-label="Close">×</button>
        </div>
      )}
    </>
  );
}
