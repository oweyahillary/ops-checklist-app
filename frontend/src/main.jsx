/**
 * main.jsx — Vite/React entry point. Wraps App in AuthProvider so every
 * screen can read the logged-in session via useAuth().
 */

import React from 'react';
import { Capacitor } from '@capacitor/core';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { IS_LOCAL } from './config';
import './styles.css';
import './android.css';

// Android app: native-style look (android.css is scoped to html.android) and
// its own bundled font, so it looks the same whatever font the phone uses.
if (IS_LOCAL) {
  document.documentElement.classList.add('android');
  import('@fontsource/roboto/latin-400.css');
  import('@fontsource/roboto/latin-500.css');
  import('@fontsource/roboto/latin-700.css');
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </React.StrictMode>
);

// Register the service worker so the app is installable on a phone home screen.
// (Registered directly rather than on `load`, which may already have fired by
// the time this module runs.)
// Not in the Android app: its files are bundled inside the APK already.
if ('serviceWorker' in navigator && !Capacitor.isNativePlatform()) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

// Android app: keep the on-phone database in step with the server, if linked.
if (IS_LOCAL) import('./local/sync.js').then((m) => m.startAutoSync()).catch(() => {});
