/**
 * pages/ManageHub.jsx — Android app "Manage" tab: the admin set-up screens
 * (checklist questions, staff, stores) grouped behind one bottom-bar item,
 * with tabs across the top.
 */

import { useState } from 'react';
import ManageChecklist from './ManageChecklist';
import ManageUsers from './ManageUsers';
import ManageStores from './ManageStores';

const TABS = [
  { key: 'checklist', label: 'Checklist' },
  { key: 'users', label: 'Staff' },
  { key: 'stores', label: 'Stores' },
];

export default function ManageHub() {
  const [tab, setTab] = useState('checklist');
  return (
    <div className="manage-hub">
      <div className="seg-tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            className={`seg-tab ${tab === t.key ? 'is-on' : ''}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="view-fade" key={tab}>
        {tab === 'checklist' && <ManageChecklist />}
        {tab === 'users' && <ManageUsers />}
        {tab === 'stores' && <ManageStores />}
      </div>
    </div>
  );
}
