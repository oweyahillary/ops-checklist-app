/**
 * pages/ManageChecklist.jsx  (admin only)
 *
 * Add / edit / reorder / deactivate checklist questions, grouped by section →
 * category. "Remove" deactivates (soft delete) so historical reports stay
 * intact; deactivated questions are shown greyed with a Restore action.
 */

import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  fetchAllItems,
  createItem,
  updateItem,
  setItemActive,
  moveItem,
  renameCategory,
} from '../api/checklistAdmin';
import { fetchSettings, updateSettings } from '../api/settings';

const SECTIONS = [
  { key: 'opening', label: 'Opening' },
  { key: 'shift', label: 'Shift' },
  { key: 'closing', label: 'Closing' },
];

const BLANK = { section: 'opening', category: '', label: '', expectedAnswer: true, requiresEvidence: false };

export default function ManageChecklist() {
  const { token } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // item | {new:true} | null
  const [form, setForm] = useState(BLANK);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [requirePhotoAll, setRequirePhotoAll] = useState(false);

  function load() {
    return fetchAllItems(token).then(setItems);
  }
  useEffect(() => {
    load().finally(() => setLoading(false));
    fetchSettings(token).then((s) => setRequirePhotoAll(!!s.require_photo_all)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function togglePhotoAll(next) {
    setRequirePhotoAll(next); // optimistic
    try {
      const s = await updateSettings({ require_photo_all: next }, token);
      setRequirePhotoAll(!!s.require_photo_all);
    } catch {
      setRequirePhotoAll(!next);
    }
  }

  const categories = useMemo(
    () => [...new Set(items.map((i) => i.category).filter(Boolean))],
    [items]
  );

  // section -> [{category, items}]
  const grouped = useMemo(() => {
    const out = {};
    for (const s of SECTIONS) out[s.key] = [];
    for (const it of items) {
      const arr = out[it.section];
      if (!arr) continue;
      let g = arr.find((x) => x.category === (it.category || '—'));
      if (!g) {
        g = { category: it.category || '—', items: [] };
        arr.push(g);
      }
      g.items.push(it);
    }
    return out;
  }, [items]);

  function openNew() {
    setForm(BLANK);
    setError(null);
    setEditing({ new: true });
  }
  function openEdit(it) {
    setForm({
      section: it.section,
      category: it.category || '',
      label: it.label,
      expectedAnswer: it.expectedAnswer !== false,
      requiresEvidence: !!it.requiresEvidence,
    });
    setError(null);
    setEditing(it);
  }

  async function save() {
    if (!form.label.trim()) {
      setError('Question text is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (editing.new) await createItem(form, token);
      else await updateItem(editing.id, form, token);
      await load();
      setEditing(null);
    } catch (err) {
      setError(err.data?.error || 'Could not save.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(it) {
    await setItemActive(it.id, !it.active, token);
    await load();
  }
  async function move(it, direction) {
    await moveItem(it.id, direction, token);
    await load();
  }
  async function rename(section, from) {
    const to = window.prompt(`Rename category “${from}” to:`, from);
    if (!to || !to.trim() || to.trim() === from) return;
    await renameCategory({ section, from, to: to.trim() }, token);
    await load();
  }

  if (loading) return <p className="loading-text">Loading checklist…</p>;

  return (
    <div className="manage">
      <div className="manage-head">
        <h2 className="dash-heading">Checklist</h2>
        <button className="btn-submit-checklist" onClick={openNew}>+ Add question</button>
      </div>

      <label className="setting-row">
        <input
          type="checkbox"
          checked={requirePhotoAll}
          onChange={(e) => togglePhotoAll(e.target.checked)}
        />
        <span>
          <strong>Require a photo on every question</strong> — staff must attach a photo to each item
          (Yes or No) before submitting. Otherwise photos stay optional except where a question
          is marked “evidence required.”
        </span>
      </label>

      {SECTIONS.map((s) => (
        <div key={s.key} className="manage-section">
          <div className="manage-section-band">{s.label}</div>
          {grouped[s.key].length === 0 && <p className="loading-text">No questions yet.</p>}
          {grouped[s.key].map((g) => (
            <div key={g.category} className="manage-cat">
              <div className="manage-cat-title">
                {g.category}
                {g.category !== '—' && (
                  <button className="cat-rename" onClick={() => rename(s.key, g.category)}>rename</button>
                )}
              </div>
              {g.items.map((it) => (
                <div key={it.id} className={`manage-item ${it.active ? '' : 'manage-item--off'}`}>
                  <div className="manage-item-main">
                    <span className="manage-item-label">{it.label}</span>
                    <span className="manage-item-tags">
                      {it.expectedAnswer === false && <span className="tag tag-flag">No = good</span>}
                      {it.requiresEvidence && <span className="tag tag-ember">Evidence</span>}
                      {!it.active && <span className="tag tag-muted">Inactive</span>}
                    </span>
                  </div>
                  <div className="manage-item-actions">
                    <button className="icon-btn" title="Move up" onClick={() => move(it, 'up')}>↑</button>
                    <button className="icon-btn" title="Move down" onClick={() => move(it, 'down')}>↓</button>
                    <button className="icon-btn" onClick={() => openEdit(it)}>Edit</button>
                    <button className="icon-btn" onClick={() => toggleActive(it)}>
                      {it.active ? 'Remove' : 'Restore'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}

      {editing && (
        <div className="drill-overlay" onClick={() => setEditing(null)} role="dialog" aria-modal="true">
          <div className="drill-modal" onClick={(e) => e.stopPropagation()}>
            <div className="drill-head">
              <h3 className="drill-title">{editing.new ? 'Add question' : 'Edit question'}</h3>
              <button className="drill-close" onClick={() => setEditing(null)} aria-label="Close">×</button>
            </div>

            <label className="field">
              <span className="field-l">Section</span>
              <select
                className="field-input"
                value={form.section}
                disabled={!editing.new}
                onChange={(e) => setForm({ ...form, section: e.target.value })}
              >
                {SECTIONS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </label>

            <label className="field">
              <span className="field-l">Category</span>
              <input
                className="field-input"
                list="cat-list"
                placeholder="e.g. Lobby & customer area"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              />
              <datalist id="cat-list">
                {categories.map((c) => <option key={c} value={c} />)}
              </datalist>
            </label>

            <label className="field">
              <span className="field-l">Question</span>
              <textarea
                className="field-input"
                rows={2}
                placeholder="What should staff check?"
                value={form.label}
                onChange={(e) => setForm({ ...form, label: e.target.value })}
              />
            </label>

            <label className="field">
              <span className="field-l">Compliant answer</span>
              <select
                className="field-input"
                value={form.expectedAnswer ? 'yes' : 'no'}
                onChange={(e) => setForm({ ...form, expectedAnswer: e.target.value === 'yes' })}
              >
                <option value="yes">Yes is good (flag a “No”)</option>
                <option value="no">No is good (flag a “Yes”)</option>
              </select>
            </label>

            <label className="field field-check">
              <input
                type="checkbox"
                checked={form.requiresEvidence}
                onChange={(e) => setForm({ ...form, requiresEvidence: e.target.checked })}
              />
              <span>Require a photo + comment (either answer)</span>
            </label>

            {error && <p className="pinpad-error">{error}</p>}
            <button className="submit-btn" onClick={save} disabled={saving}>
              {saving ? 'Saving…' : editing.new ? 'Add question' : 'Save changes'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
