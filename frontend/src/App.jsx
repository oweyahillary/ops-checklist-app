/**
 * App.jsx
 *
 * PIN-only login → role-based experience:
 *   - Admin: Insights / Stores / Checklist / Users / Manage Stores.
 *   - Normal (staff): the store → submit-a-checklist flow only (no dashboard
 *     or settings).
 * Picking a store opens StoreView; admins also see its inspections/reports.
 *
 * Android app (IS_LOCAL): a native-style shell instead — top app bar with the
 * screen's title, and for admins a bottom navigation bar:
 *   Home (Insights) · Stores · Manage (checklist, staff, stores) · More (sync,
 *   backup, log out).
 * The website keeps its tab bar.
 *
 * The app also locks itself (LockScreen — the app's own PINs): when it's
 * reopened with a saved login, after a minute in the background, and after
 * 5 minutes without a tap.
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
import ManageHub from './pages/ManageHub';
import DeviceData from './pages/DeviceData';
import LockScreen from './components/LockScreen';
import AppLogo from './components/AppLogo';
import { HomeIcon, StoreIcon, ManageIcon, MoreIcon, BackIcon, LogoutIcon } from './components/Icons';
import { onSyncChange } from './api/device';
import { IS_LOCAL } from './config';

const WEB_TABS = [
  { key: 'insights', label: 'Insights' },
  { key: 'stores', label: 'Stores' },
  { key: 'checklist', label: 'Checklist' },
  { key: 'users', label: 'Users' },
  { key: 'managestores', label: 'Manage Stores' },
];

const APP_TABS = [
  { key: 'insights', label: 'Home', title: 'Insights', Icon: HomeIcon },
  { key: 'stores', label: 'Stores', title: 'Stores', Icon: StoreIcon },
  { key: 'manage', label: 'Manage', title: 'Manage', Icon: ManageIcon },
  { key: 'more', label: 'More', title: 'More', Icon: MoreIcon },
];

/**
 * Android: { history } while a new phone downloads its past checklists, and a
 * counter that ticks when that's done (so Home and Stores reload with it).
 */
function useSyncActivity() {
  const [history, setHistory] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);
  useEffect(() => {
    if (!IS_LOCAL) return undefined;
    let off = () => {};
    let wasHistory = false;
    onSyncChange((s) => {
      setHistory(!!s.history);
      if (wasHistory && !s.history) setDataVersion((v) => v + 1);
      wasHistory = !!s.history;
    }).then((u) => (off = u));
    return () => off();
  }, []);
  return { history, dataVersion };
}

const AWAY_MS = 60 * 1000; // in the background this long → locked on return
const IDLE_MS = 5 * 60 * 1000; // no taps for this long → locked

/** Android: { locked, unlock() } — see the header comment. */
function useAppLock(user) {
  const userId = user ? user.id : null;
  // Reopening the app with a saved login starts locked; logging in doesn't.
  const [locked, setLocked] = useState(() => IS_LOCAL && userId != null);
  const lastTouch = useRef(Date.now());
  const hiddenAt = useRef(null);

  useEffect(() => {
    if (!IS_LOCAL || userId == null) return undefined;
    const touch = () => {
      lastTouch.current = Date.now();
    };
    const onVisibility = () => {
      if (document.hidden) {
        hiddenAt.current = Date.now();
      } else {
        if (hiddenAt.current && Date.now() - hiddenAt.current >= AWAY_MS) setLocked(true);
        hiddenAt.current = null;
        touch();
      }
    };
    touch();
    window.addEventListener('pointerdown', touch, true);
    window.addEventListener('keydown', touch, true);
    document.addEventListener('visibilitychange', onVisibility);
    const timer = setInterval(() => {
      if (Date.now() - lastTouch.current >= IDLE_MS) setLocked(true);
    }, 15000);
    return () => {
      window.removeEventListener('pointerdown', touch, true);
      window.removeEventListener('keydown', touch, true);
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(timer);
    };
  }, [userId]);

  const unlock = () => {
    lastTouch.current = Date.now();
    setLocked(false);
  };
  return { locked: locked && userId != null, unlock };
}

export default function App() {
  const { user, logout, setSession } = useAuth();
  const isAdmin = user && user.role === 'admin';
  const [store, setStore] = useState(null);
  const [view, setView] = useState('insights'); // admins only
  const { history, dataVersion } = useSyncActivity();
  const { locked, unlock } = useAppLock(user);

  // Android back button: leave the open store, then go back to Home; exit only from there.
  const nav = useRef({ store, view, isAdmin });
  nav.current = { store, view, isAdmin };
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    const sub = NativeApp.addListener('backButton', () => {
      const n = nav.current;
      if (n.store) setStore(null);
      else if (n.isAdmin && n.view !== 'insights') setView('insights');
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
    unlock();
  }

  // Normal users only ever pick a store and submit; no tabs.
  const activeView = isAdmin ? view : 'stores';

  if (IS_LOCAL) {
    if (!user) {
      return (
        <div className="app-shell app-shell--login">
          <Login />
        </div>
      );
    }
    const tab = APP_TABS.find((t) => t.key === activeView);
    const title = store ? store.name : isAdmin ? tab.title : 'Choose a store';
    const showNav = isAdmin && !store; // a store's screens are full-screen, with a back arrow
    return (
      <div className={`app-shell ${showNav ? 'has-bottom-nav' : ''}`}>
        {locked && (
          <LockScreen
            user={user}
            onUnlock={(token, u) => {
              setSession(token, u); // fresh token for the shift
              unlock();
            }}
            onSwitch={(token, u) => {
              setSession(token, u);
              setStore(null);
              setView('insights');
              unlock();
            }}
            onLogout={handleLogout}
          />
        )}
        <header className="app-bar">
          {store ? (
            <button className="app-bar-icon" onClick={() => setStore(null)} aria-label="Back">
              <BackIcon />
            </button>
          ) : (
            <span className="app-bar-logo">
              <AppLogo size={34} />
            </span>
          )}
          <h1 className="app-bar-title">{title}</h1>
          {!isAdmin && (
            <button className="app-bar-action" onClick={handleLogout}>
              <LogoutIcon size={20} />
              <span>Log out</span>
            </button>
          )}
        </header>
        {history && (
          <div className="sync-banner" role="status">
            <span className="sync-banner-spinner" aria-hidden="true" />
            Downloading past checklists…
          </div>
        )}

        <main className="app-main">
          <div className="app-container">
            {store ? (
              <div className="screen screen--dashboard view-fade" key="store">
                <StoreView store={store} onExit={() => setStore(null)} canReview={isAdmin} />
              </div>
            ) : (
              <div className="screen screen--dashboard view-fade" key={`${activeView}`}>
                {activeView === 'insights' && isAdmin && <Insights key={dataVersion} />}
                {activeView === 'stores' && <StoresList key={dataVersion} onSelect={setStore} />}
                {activeView === 'manage' && isAdmin && <ManageHub />}
                {activeView === 'more' && isAdmin && <DeviceData onLogout={handleLogout} />}
              </div>
            )}
          </div>
        </main>

        {showNav && (
          <nav className="bottom-nav" aria-label="Main">
            {APP_TABS.map(({ key, label, Icon }) => (
              <button
                key={key}
                className={`bottom-nav-item ${view === key ? 'is-on' : ''}`}
                aria-current={view === key ? 'page' : undefined}
                onClick={() => setView(key)}
              >
                <span className="bottom-nav-pill">
                  <Icon size={22} />
                </span>
                <span className="bottom-nav-label">{label}</span>
              </button>
            ))}
          </nav>
        )}
      </div>
    );
  }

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
                  {WEB_TABS.map((t) => (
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
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
