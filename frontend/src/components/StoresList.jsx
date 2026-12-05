/**
 * components/StoresList.jsx
 *
 * Props: onSelect (fn({ outletId, name }))
 * The dashboard landing — one card per store with its latest inspection date,
 * overall score, and open-flag count. Click a store to see its inspections.
 */

import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchStores } from '../api/inspections';
import { fetchOutlets } from '../api/auth';
import { scoreClass } from '../utils/ui';
import Skeleton from './Skeleton';

export default function StoresList({ onSelect }) {
  const { token } = useAuth();
  const [stores, setStores] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Admins get the scored summary; normal users (403 on that) fall back to
    // plain store names — enough to pick one and submit a checklist.
    fetchStores(token)
      .then(setStores)
      .catch(() =>
        fetchOutlets().then((list) =>
          setStores(list.map((o) => ({ outletId: o.id, name: o.name, pct: null, lastDate: null, flags: 0 })))
        )
      )
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) return <Skeleton rows={4} />;

  return (
    <div className="stores-grid">
      {stores.map((s) => (
        <button
          key={s.outletId}
          className="store-card"
          onClick={() => onSelect({ outletId: s.outletId, name: s.name })}
        >
          <div className="store-card-head">
            <span className="store-name">{s.name}</span>
            {s.pct !== null && (
              <span className={`score-pill ${scoreClass(s.pct)}`}>{s.pct}%</span>
            )}
          </div>
          <div className="store-meta">
            {s.lastDate ? `Last inspected ${s.lastDate}` : 'No inspections yet'}
            {s.flags > 0 && (
              <span className="store-flags"> · {s.flags} flag{s.flags > 1 ? 's' : ''}</span>
            )}
          </div>
        </button>
      ))}
    </div>
  );
}
