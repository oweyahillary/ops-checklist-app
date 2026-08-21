/**
 * pages/StoreView.jsx
 *
 * Props: store ({ outletId, name }), onExit (fn() — back to the stores list)
 * A picked store's home. From here an admin can Submit a checklist for this
 * store (section → form) or open any past inspection's full report.
 */

import { useState } from 'react';
import SectionPicker from '../components/SectionPicker';
import ChecklistForm from './ChecklistForm';
import InspectionsList from '../components/InspectionsList';
import InspectionReport from './InspectionReport';

const VIEW = { HOME: 'home', SECTION: 'section', FORM: 'form', REPORT: 'report' };

export default function StoreView({ store, onExit, canReview = true }) {
  const [view, setView] = useState(VIEW.HOME);
  const [section, setSection] = useState(null);
  const [reportDate, setReportDate] = useState(null);

  function Crumbs({ tail }) {
    return (
      <nav className="crumbs">
        <button className="crumb-link" onClick={onExit}>Stores</button>
        <span className="crumb-sep">/</span>
        {tail ? (
          <button className="crumb-link" onClick={() => setView(VIEW.HOME)}>{store.name}</button>
        ) : (
          <span className="crumb-current">{store.name}</span>
        )}
        {tail && (
          <>
            <span className="crumb-sep">/</span>
            <span className="crumb-current">{tail}</span>
          </>
        )}
      </nav>
    );
  }

  if (view === VIEW.SECTION) {
    return (
      <div>
        <Crumbs tail="New checklist" />
        <h2 className="dash-heading">{store.name} — new checklist</h2>
        <SectionPicker
          onSelect={(s) => {
            setSection(s);
            setView(VIEW.FORM);
          }}
        />
      </div>
    );
  }

  if (view === VIEW.FORM) {
    return (
      <div>
        <Crumbs tail="New checklist" />
        <ChecklistForm section={section} outletId={store.outletId} onDone={() => setView(VIEW.HOME)} />
      </div>
    );
  }

  if (view === VIEW.REPORT) {
    return (
      <div>
        <Crumbs tail={reportDate} />
        <InspectionReport store={store} date={reportDate} />
      </div>
    );
  }

  return (
    <div>
      <Crumbs tail={null} />
      <div className="store-home-head">
        <h2 className="dash-heading store-home-title">{store.name}</h2>
        <button className="btn-submit-checklist" onClick={() => setView(VIEW.SECTION)}>
          + Submit checklist
        </button>
      </div>
      {canReview && (
        <>
          <h3 className="store-home-sub">Inspections</h3>
          <InspectionsList
            store={store}
            onOpenReport={(d) => {
              setReportDate(d);
              setView(VIEW.REPORT);
            }}
          />
        </>
      )}
    </div>
  );
}
