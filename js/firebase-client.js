import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getDatabase } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { FIREBASE_CONFIG, isFirebaseConfigured } from './firebase-config.js';

let cached = null;

export function getFirebaseServices() {
  if (!isFirebaseConfigured()) return null;
  if (cached) return cached;

  const app = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
  cached = {
    app,
    db: getDatabase(app),
    auth: getAuth(app),
  };
  return cached;
}