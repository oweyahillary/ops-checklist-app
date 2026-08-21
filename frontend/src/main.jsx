/**
 * main.jsx — Vite/React entry point. Wraps App in AuthProvider so every
 * screen can read the logged-in session via useAuth().
 */

import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import './styles.css';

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
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
