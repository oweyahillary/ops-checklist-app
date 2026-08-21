/**
 * components/OutletPicker.jsx
 *
 * Props:
 *   outlets ([{id, name}]) — list to render as tap targets
 *   onSelect (fn(outletId)) — called when an outlet is tapped
 * Purpose: Login step 1. Large tap targets — this gets used on a shared
 *          tablet/phone at the outlet, often with someone standing at a
 *          counter, not sitting comfortably.
 */

export default function OutletPicker({ outlets, onSelect }) {
  return (
    <div className="picker-grid">
      {outlets.map((outlet) => (
        <button
          key={outlet.id}
          className="picker-tile"
          onClick={() => onSelect(outlet.id)}
        >
          {outlet.name}
        </button>
      ))}
    </div>
  );
}
