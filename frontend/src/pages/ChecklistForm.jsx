/**
 * pages/ChecklistForm.jsx
 *
 * Props:
 *   section ('opening'|'shift'|'closing')
 *   onDone (fn()) — called after a successful submit, or when the user
 *                   backs out, so App.jsx can return to the section picker
 *
 * Purpose: The core screen. Loads the items for `section` and presents them
 * grouped into a collapsible accordion (one open at a time). On desktop a
 * sticky rail shows a progress ring, a jump-nav of the groups, and Submit; on
 * mobile it collapses to a single column with a top progress bar and Submit at
 * the bottom. Every item must be answered Yes/No, and every flagged answer
 * (the one differing from the item's expectedAnswer) needs a comment, before
 * Submit is enabled.
 */

import { useEffect, useState, useMemo } from 'react';
import { fetchChecklistItems, submitChecklist } from '../api/submissions';
import { fetchSettings } from '../api/settings';
import { useAuth } from '../context/AuthContext';
import ChecklistGroup from '../components/ChecklistGroup';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

// An item counts as complete when it's answered, any flagged answer has a
// comment, evidence-required items have a comment + photo, and — when the
// "require a photo on every question" setting is on — every item has a photo.
function itemComplete(item, v, requirePhotoAll) {
  if (!v || v.answer === null) return false;
  const expected = item.expectedAnswer !== false;
  const flagged = v.answer !== expected;
  const requiresEvidence = item.requiresEvidence === true;
  const needsComment = flagged || requiresEvidence;
  const needsPhoto = requiresEvidence || requirePhotoAll;
  if (needsComment && v.comment.trim() === '') return false;
  if (needsPhoto && (!v.photos || v.photos.length === 0)) return false;
  return true;
}

function ProgressRing({ pct }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - pct / 100);
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" className="progress-ring" aria-hidden="true">
      <circle cx="32" cy="32" r={r} fill="none" stroke="var(--line)" strokeWidth="6" />
      <circle
        cx="32"
        cy="32"
        r={r}
        fill="none"
        stroke="var(--ember)"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={offset}
        transform="rotate(-90 32 32)"
      />
      <text x="32" y="37" textAnchor="middle" className="progress-ring-text">{pct}%</text>
    </svg>
  );
}

export default function ChecklistForm({ section, outletId, onDone }) {
  const { token } = useAuth();

  const [items, setItems] = useState([]);
  const [answers, setAnswers] = useState({}); // { [itemId]: {answer, comment, photos} }
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [openGroup, setOpenGroup] = useState(null); // category currently expanded
  const [requirePhotoAll, setRequirePhotoAll] = useState(false);

  useEffect(() => {
    fetchSettings(token)
      .then((s) => setRequirePhotoAll(!!s.require_photo_all))
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    setLoading(true);
    fetchChecklistItems(section, token)
      .then((fetched) => {
        setItems(fetched);
        setAnswers(
          Object.fromEntries(
            fetched.map((i) => [i.id, { answer: null, comment: '', photos: [] }])
          )
        );
        setOpenGroup(fetched.length ? fetched[0].category || 'Other' : null);
      })
      .finally(() => setLoading(false));
  }, [section, token]);

  // Items arrive in sort_order, so first-seen order gives the right group order.
  const groups = useMemo(() => {
    const map = new Map();
    for (const it of items) {
      const cat = it.category || 'Other';
      if (!map.has(cat)) map.set(cat, { category: cat, items: [] });
      map.get(cat).items.push(it);
    }
    return [...map.values()];
  }, [items]);

  // Merge a partial patch into the item's answer. Patching (rather than
  // replacing the whole value) means an async photo upload that resolves after
  // the user has typed a comment can't clobber that comment.
  function handleChange(itemId, patch) {
    setAnswers((prev) => ({ ...prev, [itemId]: { ...prev[itemId], ...patch } }));
  }

  // An item is "flagged" when its answer differs from the compliant answer;
  // a flagged item needs a comment before the group/section counts as complete.
  function statusFor(group) {
    let answered = 0;
    let ok = 0;
    for (const it of group.items) {
      const v = answers[it.id];
      if (v && v.answer !== null) answered += 1;
      if (itemComplete(it, v, requirePhotoAll)) ok += 1;
    }
    return { answered, total: group.items.length, complete: ok === group.items.length };
  }

  const { answeredCount, isComplete } = useMemo(() => {
    const answered = Object.values(answers).filter((v) => v.answer !== null);
    const complete =
      items.length > 0 && items.every((it) => itemComplete(it, answers[it.id], requirePhotoAll));
    return { answeredCount: answered.length, isComplete: complete };
  }, [answers, items, requirePhotoAll]);

  // When Submit is disabled, say exactly what's still blocking it.
  const blocker = useMemo(() => {
    if (isComplete || items.length === 0) return null;
    let unanswered = 0;
    const needPhoto = [];
    const needComment = [];
    for (const it of items) {
      const v = answers[it.id];
      if (!v || v.answer === null) {
        unanswered += 1;
        continue;
      }
      const expected = it.expectedAnswer !== false;
      const flagged = v.answer !== expected;
      const evidence = it.requiresEvidence === true;
      if ((flagged || evidence) && v.comment.trim() === '') needComment.push(it.label);
      if ((evidence || requirePhotoAll) && (!v.photos || v.photos.length === 0)) needPhoto.push(it.label);
    }
    if (unanswered > 0) return `${unanswered} item${unanswered > 1 ? 's' : ''} still to answer`;
    const more = (arr) => (arr.length > 1 ? ` +${arr.length - 1}` : '');
    const parts = [];
    if (needPhoto.length)
      parts.push(`Photo needed: “${needPhoto[0]}”${more(needPhoto)}`);
    if (needComment.length) parts.push(`Comment needed: “${needComment[0]}”${more(needComment)}`);
    return parts.join(' · ');
  }, [isComplete, items, answers, requirePhotoAll]);

  function toggleGroup(cat) {
    setOpenGroup((cur) => (cur === cat ? null : cat));
  }

  function openNextAfter(cat) {
    const idx = groups.findIndex((g) => g.category === cat);
    const next = groups[idx + 1];
    setOpenGroup(next ? next.category : null);
  }

  async function handleSubmit() {
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitChecklist(
        {
          outletId,
          section,
          shiftDate: todayIso(),
          answers: items.map((i) => ({
            checklistItemId: i.id,
            answer: answers[i.id].answer,
            comment: answers[i.id].comment || undefined,
            attachmentIds: (answers[i.id].photos || []).map((p) => p.id),
          })),
        },
        token
      );
      onDone();
    } catch (err) {
      setSubmitError(
        err.status === 409
          ? 'Already submitted for this section today.'
          : 'Submit failed — check your connection and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <p className="loading-text">Loading checklist…</p>;

  const pct = items.length ? Math.round((answeredCount / items.length) * 100) : 0;

  const submitButton = (extraClass) => (
    <button
      className={`submit-btn ${extraClass}`}
      disabled={!isComplete || submitting}
      onClick={handleSubmit}
    >
      {submitting ? 'Submitting…' : 'Submit checklist'}
    </button>
  );

  return (
    <div className="checklist-form">
      <div className="checklist-header">
        <button className="link-back" onClick={onDone}>&larr; Back</button>
        <span className="checklist-progress">
          {answeredCount}/{items.length} answered
        </span>
      </div>

      <div className="progress-bar progress-bar--mobile">
        <div className="progress-bar-fill" style={{ width: `${pct}%` }} />
      </div>

      <div className="checklist-body">
        <aside className="checklist-rail">
          <div className="rail-progress">
            <ProgressRing pct={pct} />
            <div>
              <div className="rail-count">{answeredCount}/{items.length}</div>
              <div className="rail-sub">answered</div>
            </div>
          </div>

          <nav className="rail-nav">
            {groups.map((g) => {
              const st = statusFor(g);
              return (
                <button
                  key={g.category}
                  className={`rail-nav-item ${openGroup === g.category ? 'active' : ''} ${st.complete ? 'complete' : ''}`}
                  onClick={() => setOpenGroup(g.category)}
                >
                  <span className="rail-nav-name">{g.category}</span>
                  <span className="rail-nav-count">
                    {st.complete ? '✓' : `${st.answered}/${st.total}`}
                  </span>
                </button>
              );
            })}
          </nav>

          {submitError && <p className="pinpad-error">{submitError}</p>}
          {blocker && <p className="submit-blockers">{blocker}</p>}
          {submitButton('submit-btn--rail')}
        </aside>

        <div className="checklist-main">
          {groups.map((g, i) => (
            <ChecklistGroup
              key={g.category}
              group={g}
              status={statusFor(g)}
              isOpen={openGroup === g.category}
              answers={answers}
              onToggle={() => toggleGroup(g.category)}
              onChange={handleChange}
              onNext={() => openNextAfter(g.category)}
              nextLabel={groups[i + 1] ? groups[i + 1].category : null}
            />
          ))}

          <div className="submit-bar">
            {submitError && <p className="pinpad-error submit-bar-error">{submitError}</p>}
            {blocker && <p className="submit-blockers">{blocker}</p>}
            <div className="submit-bar-row">
              <span className="submit-bar-count">
                {answeredCount}/{items.length}
              </span>
              <button
                className="submit-btn submit-bar-btn"
                disabled={!isComplete || submitting}
                onClick={handleSubmit}
              >
                {submitting ? 'Submitting…' : 'Submit checklist'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
