/**
 * pages/ManageStores.jsx  (admin only)
 *
 * List stores (outlets), add new ones, edit name + manager email, and
 * remove/restore. "Remove" is a soft delete — a removed store drops out of the
 * login and submit-a-checklist pickers but keeps its inspection history and can
 * be restored. Store names must be unique. The manager email (optional) is
 * CC'd on the day's report once all checklists for that store are submitted.
 */

import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchStoresAdmin, createStore, updateStore, setStoreActive, deleteStore } from '../api/stores';

export default function ManageStores() {
  const { token } = useAuth();
  const [stores, setStores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // {new:true} | store | null
  const [form, setForm] = useState({ name: '', managerEmail: '' });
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
    setForm({ name: '', managerEmail: '' });
    setError(null);
    setEditing({ new: true });
  }
  function openEdit(s) {
    setForm({ name: s.name, managerEmail: s.manager_email || '' });
    setError(null);
    setEditing(s);
  }

  async function save() {
    if (!form.name.trim()) return setError('Store name is required.');
    setSaving(true);
    setError(null);
    const body = { name: form.name.trim(), managerEmail: form.managerEmail.trim() };
    try {
      if (editing.new) {
        await createStore(body, token);
      } else {
        await updateStore(editing.id, body, token);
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
              {!s.active && <span className="tag tag-muted">Archived</span>}
              {s.inspections > 0 && (
                <span className="tag tag-muted">{s.inspections} inspection{s.inspections > 1 ? 's' : ''}</span>
              )}
              {s.manager_email && (
                <div style={{ fontSize: '12px', color: '#666', marginTop: '2px' }}>✉ {s.manager_email}</div>
              )}
            </div>
            <div className="manage-item-actions">
              <button className="icon-btn" onClick={() => openEdit(s)}>Edit</button>
              <button className="icon-btn" onClick={() => toggleActive(s)}>
                {s.active ? 'Archive' : 'Restore'}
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
              <h3 className="drill-title">{editing.new ? 'Add store' : 'Edit store'}</h3>
              <button className="drill-close" onClick={() => setEditing(null)} aria-label="Close">×</button>
            </div>

            <label className="field">
              <span className="field-l">Store name</span>
              <input
                className="field-input"
                value={form.name}
                placeholder="e.g. Westlands Branch"
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                autoFocus
              />
            </label>

            <label className="field">
              <span className="field-l">Manager email <span style={{ color: '#888', fontWeight: 400 }}>(optional)</span></span>
              <input
                className="field-input"
                type="email"
                value={form.managerEmail}
                placeholder="manager@store.com"
                onChange={(e) => setForm({ ...form, managerEmail: e.target.value })}
                onKeyDown={(e) => e.key === 'Enter' && save()}
              />
              <span style={{ fontSize: '12px', color: '#888', marginTop: '4px' }}>
                Gets the day's report email once all checklists are submitted.
              </span>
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
