import {
  signInAnonymously,
  onAuthStateChanged,
  signOut,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  ref,
  get,
  set,
  remove,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';
import { SESSIONS_ROOT, isFirebaseConfigured } from './firebase-config.js';
import { getFirebaseServices } from './firebase-client.js';

export class AuthManager {
  constructor() {
    this.mode = isFirebaseConfigured() ? 'firebase' : 'local';
    this.canEdit = this.mode === 'local';
    this.status = this.mode === 'local' ? 'local' : 'checking';
    this.uid = null;
    this.listeners = new Set();
    this.services = null;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit() {
    const state = this.getState();
    for (const listener of this.listeners) listener(state);
  }

  getState() {
    return {
      mode: this.mode,
      canEdit: this.canEdit,
      status: this.status,
      uid: this.uid,
    };
  }

  init() {
    if (this.mode !== 'firebase') {
      this.emit();
      return;
    }

    this.services = getFirebaseServices();
    if (!this.services) {
      this.mode = 'local';
      this.canEdit = true;
      this.status = 'local';
      this.emit();
      return;
    }

    onAuthStateChanged(this.services.auth, async (user) => {
      if (!user) {
        this.uid = null;
        this.canEdit = false;
        this.status = 'locked';
        this.emit();
        return;
      }

      this.uid = user.uid;
      try {
        const sessionRef = ref(this.services.db, `${SESSIONS_ROOT}/${user.uid}`);
        const snap = await get(sessionRef);
        const savedPin = snap.val()?.pin;

        if (!savedPin) {
          this.canEdit = false;
          this.status = 'locked';
          this.emit();
          return;
        }

        // Re-verify against current server passcode (handles passcode rotation)
        await set(sessionRef, { pin: savedPin, unlockedAt: Date.now() });
        this.canEdit = true;
        this.status = 'unlocked';
      } catch {
        this.canEdit = false;
        this.status = 'locked';
      }
      this.emit();
    });
  }

  async unlock(passcode) {
    if (this.mode !== 'firebase') {
      this.canEdit = true;
      this.emit();
      return true;
    }

    const clean = String(passcode || '').trim();
    if (!clean) throw new Error('Enter the group passcode.');

    const { auth, db } = this.services;
    let user = auth.currentUser;
    if (!user) {
      const cred = await signInAnonymously(auth);
      user = cred.user;
    }

    try {
      await set(ref(db, `${SESSIONS_ROOT}/${user.uid}`), {
        pin: clean,
        unlockedAt: Date.now(),
      });
      this.uid = user.uid;
      this.canEdit = true;
      this.status = 'unlocked';
      this.emit();
      return true;
    } catch (err) {
      const msg = String(err?.code || err?.message || '');
      if (msg.includes('PERMISSION_DENIED') || msg.includes('permission_denied')) {
        throw new Error('Incorrect passcode. Ask your group host for the current code.');
      }
      throw new Error('Could not verify passcode. Check Anonymous Auth and DB rules.');
    }
  }

  async lock() {
    if (this.mode !== 'firebase' || !this.services) return;
    const { auth, db } = this.services;
    try {
      if (auth.currentUser) {
        await remove(ref(db, `${SESSIONS_ROOT}/${auth.currentUser.uid}`));
      }
      await signOut(auth);
    } finally {
      this.uid = null;
      this.canEdit = false;
      this.status = 'locked';
      this.emit();
    }
  }
}