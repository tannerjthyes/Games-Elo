export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyD4F0evFbuuflJUlmcCJp0oHTHIT1P7XOQ',
  authDomain: 'elo-games-b4fed.firebaseapp.com',
  databaseURL: 'https://elo-games-b4fed-default-rtdb.firebaseio.com',
  projectId: 'elo-games-b4fed',
  storageBucket: 'elo-games-b4fed.firebasestorage.app',
  messagingSenderId: '1076980147251',
  appId: '1:1076980147251:web:4d82cafc5f396ea358af46',
};

/** Top-level namespace inside Realtime Database */
export const DB_ROOT = 'codenames_v2';

export function isFirebaseConfigured() {
  return (
    Boolean(FIREBASE_CONFIG.databaseURL) &&
    Boolean(FIREBASE_CONFIG.apiKey) &&
    !FIREBASE_CONFIG.databaseURL.includes('YOUR_PROJECT_ID') &&
    !FIREBASE_CONFIG.apiKey.includes('YOUR_API_KEY')
  );
}