/**
 * components/ChecklistGroup.jsx
 *
 * Props:
 *   group   ({category, items[]}) — one accordion section and its items
 *   status  ({answered, total, complete}) — progress for this group
 *   isOpen  (bool) — whether this group is expanded (single-open accordion)
 *   answers ({[itemId]: {answer, comment}}) — shared answer state
 *   onToggle (fn()) — expand/collapse this group
 *   onChange (fn(itemId, value)) — bubble an item answer change up
 *   onNext   (fn()) — open the next group (flow through the section)
 *   nextLabel (string|null) — name of the next group, or null if last
 * Purpose: A collapsible chunk of the checklist. Breaks a long section (e.g.
 *          Opening's 51 items) into scannable areas so staff aren't faced
 *          with one endless scroll. The header shows live progress and a
 *          green check once the group is done.
 */

import ChecklistItem from './ChecklistItem';

export default function ChecklistGroup({
  group,
  status,
  isOpen,
  answers,
  onToggle,
  onChange,
  onNext,
  nextLabel,
}) {
  return (
    <div className={`checklist-group ${status.complete ? 'checklist-group--complete' : ''}`}>
      <button
        type="button"
        className="group-header"
        onClick={onToggle}
        aria-expanded={isOpen}
      >
        <span className="group-title">{group.category}</span>
        <span className="group-meta">
          <span className={`group-progress ${status.complete ? 'group-progress--done' : ''}`}>
            {status.answered}/{status.total}
          </span>
          <span className="group-mark">{status.complete ? '✓' : isOpen ? '▾' : '▸'}</span>
        </span>
      </button>

      {isOpen && (
        <div className="group-body">
          {group.items.map((item) => (
            <ChecklistItem
              key={item.id}
              item={item}
              value={answers[item.id]}
              onChange={onChange}
            />
          ))}
          {nextLabel && (
            <button type="button" className="group-next" onClick={onNext}>
              Next: {nextLabel} ›
            </button>
          )}
        </div>
      )}
    </div>
  );
}
