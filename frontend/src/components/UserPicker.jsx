/**
 * components/UserPicker.jsx
 *
 * Props:
 *   users ([{id, name, role}]) — staff at the already-selected outlet
 *   onSelect (fn(userId)) — called when a name is tapped
 *   onBack (fn()) — return to outlet selection
 * Purpose: Login step 2 — pick who you are before entering your PIN.
 */

export default function UserPicker({ users, onSelect, onBack }) {
  return (
    <div>
      <button className="link-back" onClick={onBack}>&larr; Change outlet</button>
      <div className="picker-grid">
        {users.map((u) => (
          <button key={u.id} className="picker-tile" onClick={() => onSelect(u.id)}>
            {u.name}
          </button>
        ))}
      </div>
    </div>
  );
}
