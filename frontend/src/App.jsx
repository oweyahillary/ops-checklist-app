/**
 * App.jsx
 *
 * PIN-only login → role-based experience:
 *   - Admin: Insights / Stores / Checklist / Users tabs.
 *   - Normal (staff): the store → submit-a-checklist flow only (no dashboard
 *     or settings).
 * Picking a store opens StoreView; admins also see its inspections/reports.
 */

import { useEffect, useRef, useState } from 'react';
import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useAuth } from './context/AuthContext';
import Login from './pages/Login';
import StoresList from './components/StoresList';
import StoreView from './pages/StoreView';
import Insights from './pages/Insights';
import ManageChecklist from './pages/ManageChecklist';
import ManageUsers from './pages/ManageUsers';
import ManageStores from './pages/ManageStores';
import DeviceData from './pages/DeviceData';
import { IS_LOCAL } from './config';

const ADMIN_TABS = [
  { key: 'insights', label: 'Insights' },
  { key: 'stores', label: 'Stores' },
  { key: 'checklist', label: 'Checklist' },
  { key: 'users', label: 'Users' },
  { key: 'managestores', label: 'Manage Stores' },
  // On-device data needs backing up; a server deployment doesn't.
  ...(IS_LOCAL ? [{ key: 'backup', label: 'Backup' }] : []),
];

export default function App() {
  const { user, logout } = useAuth();
  const isAdmin = user && user.role === 'admin';
  const [store, setStore] = useState(null);
  const [view, setView] = useState('insights'); // admins only

  // Android back button: leave the open store first; exit only from the top.
  const storeRef = useRef(store);
  storeRef.current = store;
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    const sub = NativeApp.addListener('backButton', () => {
      if (storeRef.current) setStore(null);
      else NativeApp.exitApp();
    });
    return () => {
      sub.then((h) => h.remove());
    };
  }, []);

  function handleLogout() {
    logout();
    setStore(null);
    setView('insights');
  }

  // Normal users only ever pick a store and submit; no tabs.
  const activeView = isAdmin ? view : 'stores';

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner">
          <span className="app-title">OPS Checklist</span>
          {user && (
            <div className="app-header-user">
              <button className="link-back" onClick={handleLogout}>Log out</button>
            </div>
          )}
        </div>
      </header>

      <main className="app-main">
        <div className="app-container">
          {!user && (
            <div className="screen screen--login">
              <Login />
            </div>
          )}

          {user && store && (
            <div className="screen screen--dashboard">
              <StoreView store={store} onExit={() => setStore(null)} canReview={isAdmin} />
            </div>
          )}

          {user && !store && (
            <div className="screen screen--dashboard">
              {isAdmin && (
                <div className="main-nav">
                  {ADMIN_TABS.map((t) => (
                    <button
                      key={t.key}
                      className={`main-nav-tab ${view === t.key ? 'active' : ''}`}
                      onClick={() => setView(t.key)}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              )}

              {activeView === 'insights' && isAdmin && <Insights />}
              {activeView === 'stores' && <StoresList onSelect={setStore} />}
              {activeView === 'checklist' && isAdmin && <ManageChecklist />}
              {activeView === 'users' && isAdmin && <ManageUsers />}
              {activeView === 'managestores' && isAdmin && <ManageStores />}
              {activeView === 'backup' && isAdmin && IS_LOCAL && <DeviceData />}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
