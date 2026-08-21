/**
 * pages/ManageStores.jsx  (admin only)
 *
 * List stores (outlets), add new ones, rename them, and remove/restore.
 * "Remove" is a soft delete — a removed store drops out of the login and
 * submit-a-checklist pickers but keeps its inspection history and can be
 * restored. Store names must be unique.
 */

import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchStoresAdmin, createStore, updateStore, setStoreActive, deleteStore } from '../api/stores';

export default function ManageStores() {
  const { token } = useAuth();
  const [stores, setStores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // {new:true} | store | null
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  function load() {
    return fetchStoresAdmin(token).then(setStores);
  }
  useEffect(() => {
    load().finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  function openNew() {
    setName('');
    setError(null);
    setEditing({ new: true });
  }
  function openEdit(s) {
    setName(s.name);
    setError(null);
    setEditing(s);
  }

  async function save() {
    if (!name.trim()) return setError('Store name is required.');
    setSaving(true);
    setError(null);
    try {
      if (editing.new) {
        await createStore({ name: name.trim() }, token);
      } else {
        await updateStore(editing.id, { name: name.trim() }, token);
      }
      await load();
      setEditing(null);
    } catch (err) {
      setError(err.data?.error || 'Could not save.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(s) {
    await setStoreActive(s.id, !s.active, token);
    await load();
  }

  async function removePermanently(s) {
    if (!window.confirm(`Permanently delete "${s.name}"? This cannot be undone.`)) return;
    try {
      await deleteStore(s.id, token);
      await load();
    } catch (err) {
      window.alert(err.data?.error || 'Could not delete this store.');
    }
  }

  if (loading) return <p className="loading-text">Loading stores…</p>;

  return (
    <div className="manage">
      <div className="manage-head">
        <h2 className="dash-heading">Stores</h2>
        <button className="btn-submit-checklist" onClick={openNew}>+ Add store</button>
      </div>

      <div className="user-list">
        {stores.map((s) => (
          <div key={s.id} className={`user-row ${s.active ? '' : 'user-row--off'}`}>
            <div>
              <span className="user-name">{s.name}</span>
              {!s.active && <span className="tag tag-muted">Removed</span>}
              {s.inspections > 0 && (
                <span className="tag tag-muted">{s.inspections} inspection{s.inspections > 1 ? 's' : ''}</span>
              )}
            </div>
            <div className="manage-item-actions">
              <button className="icon-btn" onClick={() => openEdit(s)}>Rename</button>
              <button className="icon-btn" onClick={() => toggleActive(s)}>
                {s.active ? 'Remove' : 'Restore'}
              </button>
              {s.inspections === 0 && (
                <button className="icon-btn" style={{ color: '#c1121f' }} onClick={() => removePermanently(s)}>
                  Delete forever
                </button>
              )}
            </div>
          </div>
        ))}
        {stores.length === 0 && <p className="loading-text">No stores yet. Add your first store.</p>}
      </div>

      {editing && (
        <div className="drill-overlay" onClick={() => setEditing(null)} role="dialog" aria-modal="true">
          <div className="drill-modal" onClick={(e) => e.stopPropagation()}>
            <div className="drill-head">
              <h3 className="drill-title">{editing.new ? 'Add store' : 'Rename store'}</h3>
              <button className="drill-close" onClick={() => setEditing(null)} aria-label="Close">×</button>
            </div>

            <label className="field">
              <span className="field-l">Store name</span>
              <input
                className="field-input"
                value={name}
                placeholder="e.g. Westlands Branch"
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && save()}
                autoFocus
              />
            </label>

            {error && <p className="pinpad-error">{error}</p>}
            <button className="submit-btn" onClick={save} disabled={saving}>
              {saving ? 'Saving…' : editing.new ? 'Create store' : 'Save changes'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
