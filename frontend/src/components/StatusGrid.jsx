/**
 * components/StatusGrid.jsx
 *
 * Props:
 *   outlets ([{id, name}]) — full outlet list, so outlets with NO
 *            submission yet still show up (as "—")
 *   submissions ([{outletId, section, flaggedCount}]) — what's actually
 *            been submitted for the selected date (from fetchTodayStatus)
 * Purpose: One row per outlet, one column per section. Cell shows:
 *            "—"        nothing submitted yet
 *            "✓"        submitted, nothing flagged
 *            "✓ (n)"    submitted, n flagged answers — styled as a warning
 *          This is the "who hasn't done their checklist yet" view, which
 *          a plain list of submissions can't answer on its own — you need
 *          the full outlet list to see what's MISSING.
 */

const SECTIONS = [
  { key: 'opening', label: 'Opening' },
  { key: 'shift', label: 'Shift' },
  { key: 'closing', label: 'Closing' },
];

export default function StatusGrid({ outlets, submissions }) {
  function findCell(outletId, section) {
    return submissions.find((s) => s.outletId === outletId && s.section === section);
  }

  return (
    <table className="status-grid">
      <thead>
        <tr>
          <th>Outlet</th>
          {SECTIONS.map((s) => (
            <th key={s.key}>{s.label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {outlets.map((outlet) => (
          <tr key={outlet.id}>
            <td className="status-grid-outlet">{outlet.name}</td>
            {SECTIONS.map((s) => {
              const cell = findCell(outlet.id, s.key);
              if (!cell) {
                return <td key={s.key} className="status-cell status-cell--missing">—</td>;
              }
              if (cell.flaggedCount > 0) {
                return (
                  <td key={s.key} className="status-cell status-cell--flagged">
                    ✓ ({cell.flaggedCount})
                  </td>
                );
              }
              return <td key={s.key} className="status-cell status-cell--ok">✓</td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
