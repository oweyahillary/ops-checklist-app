/**
 * pages/ManageUsers.jsx  (admin only)
 *
 * List users, add new ones, edit name/role, and reset a PIN. Two roles: Admin
 * (full access) and Normal (submit checklists only). Login is PIN-only so each
 * PIN must be unique. "Remove" deactivates (soft) so history stays.
 */

import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchUsers, createUser, updateUser, setUserActive } from '../api/users';

const BLANK = { name: '', role: 'staff', pin: '', email: '' };

export default function ManageUsers() {
  const { token, user } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // {new:true} | user | null
  const [form, setForm] = useState(BLANK);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  function load() {
    return fetchUsers(token).then(setUsers);
  }
  useEffect(() => {
    load().finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  function openNew() {
    setForm(BLANK);
    setError(null);
    setEditing({ new: true });
  }
  function openEdit(u) {
    setForm({ name: u.name, role: u.role, pin: '', email: u.email || '' });
    setError(null);
    setEditing(u);
  }

  async function save() {
    if (!form.name.trim()) return setError('Name is required.');
    const settingPin = form.pin !== '';
    if ((editing.new || settingPin) && !/^\d{4}$/.test(form.pin)) {
      return setError(editing.new ? 'PIN must be 4 digits.' : 'New PIN must be 4 digits.');
    }
    setSaving(true);
    setError(null);
    try {
      if (editing.new) {
        await createUser({ name: form.name.trim(), role: form.role, pin: form.pin, email: form.email.trim() }, token);
      } else {
        const body = { name: form.name.trim(), role: form.role, email: form.email.trim() };
        if (settingPin) body.pin = form.pin;
        await updateUser(editing.id, body, token);
      }
      await load();
      setEditing(null);
    } catch (err) {
      setError(err.data?.error || 'Could not save.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(u) {
    await setUserActive(u.id, !u.active, token);
    await load();
  }

  if (loading) return <p className="loading-text">Loading users…</p>;

  return (
    <div className="manage">
      <div className="manage-head">
        <h2 className="dash-heading">Users</h2>
        <button className="btn-submit-checklist" onClick={openNew}>+ Add user</button>
      </div>

      <div className="user-list">
        {users.map((u) => (
          <div key={u.id} className={`user-row ${u.active ? '' : 'user-row--off'}`}>
            <div>
              <span className="user-name">{u.name}</span>
              <span className={`tag ${u.role === 'admin' ? 'tag-ember' : 'tag-muted'}`}>
                {u.role === 'admin' ? 'Admin' : 'Normal'}
              </span>
              {!u.active && <span className="tag tag-muted">Inactive</span>}
              {u.email && <div style={{ fontSize: '12px', color: '#666', marginTop: '2px' }}>✉ {u.email}</div>}
            </div>
            <div className="manage-item-actions">
              <button className="icon-btn" onClick={() => openEdit(u)}>Edit / PIN</button>
              {u.id !== user.id && (
                <button className="icon-btn" onClick={() => toggleActive(u)}>
                  {u.active ? 'Remove' : 'Restore'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {editing && (
        <div className="drill-overlay" onClick={() => setEditing(null)} role="dialog" aria-modal="true">
          <div className="drill-modal" onClick={(e) => e.stopPropagation()}>
            <div className="drill-head">
              <h3 className="drill-title">{editing.new ? 'Add user' : 'Edit user'}</h3>
              <button className="drill-close" onClick={() => setEditing(null)} aria-label="Close">×</button>
            </div>

            <label className="field">
              <span className="field-l">Name</span>
              <input
                className="field-input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>

            <label className="field">
              <span className="field-l">Role</span>
              <select
                className="field-input"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
              >
                <option value="staff">Normal — submit checklists only</option>
                <option value="admin">Admin — full access</option>
              </select>
            </label>

            <label className="field">
              <span className="field-l">Email <span style={{ color: '#888', fontWeight: 400 }}>(optional)</span></span>
              <input
                className="field-input"
                type="email"
                placeholder="name@company.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
              <span style={{ fontSize: '12px', color: '#888', marginTop: '4px' }}>
                Admins with an email get the day's report when a store completes all its checklists.
              </span>
            </label>

            <label className="field">
              <span className="field-l">
                {editing.new ? 'PIN (4 digits, unique)' : 'New PIN (leave blank to keep current)'}
              </span>
              <input
                className="field-input"
                inputMode="numeric"
                maxLength={4}
                placeholder={editing.new ? 'e.g. 2468' : '••••'}
                value={form.pin}
                onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, '').slice(0, 4) })}
              />
            </label>

            {error && <p className="pinpad-error">{error}</p>}
            <button className="submit-btn" onClick={save} disabled={saving}>
              {saving ? 'Saving…' : editing.new ? 'Create user' : 'Save changes'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
