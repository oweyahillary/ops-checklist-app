/**
 * pages/AdminDashboard.jsx
 *
 * Props: none (reads token/role from useAuth())
 * Purpose: Manager/admin dashboard, a three-level drill-down:
 *   Stores  →  a store's inspection history  →  one inspection's full report.
 * Breadcrumbs step back up. The full report shows every item (passed and
 * failed) with viewable photos and a full-report PDF download.
 */

import { useState } from 'react';
import StoresList from '../components/StoresList';
import InspectionsList from '../components/InspectionsList';
import InspectionReport from './InspectionReport';

export default function AdminDashboard() {
  const [store, setStore] = useState(null); // { outletId, name }
  const [date, setDate] = useState(null); // 'YYYY-MM-DD'

  function goStores() {
    setStore(null);
    setDate(null);
  }
  function goInspections() {
    setDate(null);
  }

  if (store && date) {
    return (
      <div className="dashboard">
        <nav className="crumbs">
          <button className="crumb-link" onClick={goStores}>Stores</button>
          <span className="crumb-sep">/</span>
          <button className="crumb-link" onClick={goInspections}>{store.name}</button>
          <span className="crumb-sep">/</span>
          <span className="crumb-current">{date}</span>
        </nav>
        <InspectionReport store={store} date={date} />
      </div>
    );
  }

  if (store) {
    return (
      <div className="dashboard">
        <nav className="crumbs">
          <button className="crumb-link" onClick={goStores}>Stores</button>
          <span className="crumb-sep">/</span>
          <span className="crumb-current">{store.name}</span>
        </nav>
        <h2 className="dash-heading">{store.name} — inspections</h2>
        <InspectionsList store={store} onOpenReport={setDate} />
      </div>
    );
  }

  return (
    <div className="dashboard">
      <h2 className="dash-heading">Stores</h2>
      <StoresList onSelect={setStore} />
    </div>
  );
}
