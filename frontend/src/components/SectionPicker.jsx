/**
 * components/SectionPicker.jsx
 *
 * Props:
 *   onSelect (fn(section: 'opening'|'shift'|'closing')) — called on tap
 * Purpose: Landing choice after login — which checklist is being filled
 *          out right now. Kept separate from ChecklistForm so the form
 *          component only ever deals with one section at a time.
 */

const SECTIONS = [
  { key: 'opening', label: 'Opening Duties' },
  { key: 'shift', label: 'Shift Operation' },
  { key: 'closing', label: 'Closing Duties' },
];

export default function SectionPicker({ onSelect }) {
  return (
    <div className="picker-grid">
      {SECTIONS.map((s) => (
        <button key={s.key} className="picker-tile" onClick={() => onSelect(s.key)}>
          {s.label}
        </button>
      ))}
    </div>
  );
}
