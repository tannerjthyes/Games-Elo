import {
  ref,
  onValue,
  set,
  update,
  remove,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';
import { DB_ROOT, isFirebaseConfigured } from './firebase-config.js';
import { getFirebaseServices } from './firebase-client.js';
import { createSampleSeason } from './seed-data.js';

const LOCAL_CACHE_KEY = 'codenames_v2_cache';

function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function mapToList(obj) {
  if (!obj || typeof obj !== 'object') return [];
  return Object.values(obj).filter(Boolean);
}

function listToMap(list) {
  const out = {};
  for (const item of list) {
    if (item && item.id) out[item.id] = item;
  }
  return out;
}

export class DataStore {
  constructor() {
    this.players = [];
    this.matches = [];
    this.mode = isFirebaseConfigured() ? 'firebase' : 'local';
    this.status = this.mode === 'firebase' ? 'connecting' : 'local';
    this.listeners = new Set();
    this.db = null;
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
      players: [...this.players].sort((a, b) => a.name.localeCompare(b.name)),
      matches: [...this.matches].sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return (a.createdAt || 0) - (b.createdAt || 0);
      }),
      mode: this.mode,
      status: this.status,
    };
  }

  saveLocalCache() {
    try {
      localStorage.setItem(
        LOCAL_CACHE_KEY,
        JSON.stringify({ players: this.players, matches: this.matches })
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  loadLocalCache() {
    try {
      const raw = localStorage.getItem(LOCAL_CACHE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.players) && Array.isArray(parsed.matches)) {
        this.players = parsed.players;
        this.matches = parsed.matches;
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  init() {
    if (this.mode === 'firebase') {
      this.loadLocalCache();
      this.emit();
      this._initFirebase();
    } else {
      const loaded = this.loadLocalCache();
      if (!loaded) {
        const seed = createSampleSeason();
        this.players = seed.players;
        this.matches = seed.matches;
        this.saveLocalCache();
      }
      this.status = 'local';
      this.emit();
    }
  }

  _initFirebase() {
    try {
      const services = getFirebaseServices();
      if (!services) throw new Error('Firebase not configured');
      this.db = services.db;

      onValue(ref(this.db, '.info/connected'), (snap) => {
        this.status = snap.val() === true ? 'live' : 'offline';
        this.emit();
      });

      onValue(
        ref(this.db, DB_ROOT),
        (snap) => {
          const val = snap.val() || {};
          this.players = mapToList(val.players);
          this.matches = mapToList(val.matches).map((m) => ({
            ...m,
            redOperatives: Array.isArray(m.redOperatives)
              ? m.redOperatives
              : mapToList(m.redOperatives),
            blueOperatives: Array.isArray(m.blueOperatives)
              ? m.blueOperatives
              : mapToList(m.blueOperatives),
          }));
          this.saveLocalCache();
          this.emit();
        },
        (err) => {
          console.error('Firebase read error:', err);
          this.status = 'offline';
          this.emit();
        }
      );
    } catch (err) {
      console.error('Firebase init failed, falling back to localStorage:', err);
      this.mode = 'local';
      this.status = 'local';
      this.emit();
    }
  }

  async _safeWrite(fn) {
    try {
      return await fn();
    } catch (err) {
      const msg = String(err?.code || err?.message || '');
      if (msg.includes('PERMISSION_DENIED') || msg.includes('permission_denied')) {
        throw new Error('Editing is locked. Click "Unlock Editing" and enter the group passcode.');
      }
      throw err;
    }
  }

  async addPlayer(name) {
    const clean = name.trim();
    if (!clean) throw new Error('Player name cannot be empty.');
    if (this.players.some((p) => p.name.toLowerCase() === clean.toLowerCase())) {
      throw new Error(`"${clean}" already exists.`);
    }
    const player = { id: uid('p'), name: clean, createdAt: Date.now() };
    if (this.mode === 'firebase' && this.db) {
      await this._safeWrite(() => set(ref(this.db, `${DB_ROOT}/players/${player.id}`), player));
    } else {
      this.players.push(player);
      this.saveLocalCache();
      this.emit();
    }
    return player;
  }

  async renamePlayer(id, newName) {
    const clean = newName.trim();
    if (!clean) throw new Error('Name cannot be empty.');
    if (this.mode === 'firebase' && this.db) {
      await this._safeWrite(() => update(ref(this.db, `${DB_ROOT}/players/${id}`), { name: clean }));
    } else {
      this.players = this.players.map((p) => (p.id === id ? { ...p, name: clean } : p));
      this.saveLocalCache();
      this.emit();
    }
  }

  async deletePlayer(id) {
    const inUse = this.matches.some(
      (m) =>
        m.redSpymaster === id ||
        m.blueSpymaster === id ||
        m.redOperatives.includes(id) ||
        m.blueOperatives.includes(id)
    );
    if (inUse) {
      throw new Error('Cannot remove a player with logged matches. Rename them or delete their matches first.');
    }
    if (this.mode === 'firebase' && this.db) {
      await this._safeWrite(() => remove(ref(this.db, `${DB_ROOT}/players/${id}`)));
    } else {
      this.players = this.players.filter((p) => p.id !== id);
      this.saveLocalCache();
      this.emit();
    }
  }

  async addMatch(matchInput) {
    const match = { ...matchInput, id: uid('m'), createdAt: Date.now() };
    if (this.mode === 'firebase' && this.db) {
      await this._safeWrite(() => set(ref(this.db, `${DB_ROOT}/matches/${match.id}`), match));
    } else {
      this.matches.push(match);
      this.saveLocalCache();
      this.emit();
    }
    return match;
  }

  async updateMatch(id, matchInput) {
    const existing = this.matches.find((m) => m.id === id);
    const updated = { ...existing, ...matchInput, id, updatedAt: Date.now() };
    if (this.mode === 'firebase' && this.db) {
      await this._safeWrite(() => set(ref(this.db, `${DB_ROOT}/matches/${id}`), updated));
    } else {
      this.matches = this.matches.map((m) => (m.id === id ? updated : m));
      this.saveLocalCache();
      this.emit();
    }
  }

  async deleteMatch(id) {
    if (this.mode === 'firebase' && this.db) {
      await this._safeWrite(() => remove(ref(this.db, `${DB_ROOT}/matches/${id}`)));
    } else {
      this.matches = this.matches.filter((m) => m.id !== id);
      this.saveLocalCache();
      this.emit();
    }
  }

  async seedSampleData() {
    const seed = createSampleSeason();
    if (this.mode === 'firebase' && this.db) {
      await this._safeWrite(() =>
        set(ref(this.db, DB_ROOT), {
          players: listToMap(seed.players),
          matches: listToMap(seed.matches),
        })
      );
    } else {
      this.players = seed.players;
      this.matches = seed.matches;
      this.saveLocalCache();
      this.emit();
    }
  }

  async clearAllData() {
    if (this.mode === 'firebase' && this.db) {
      await this._safeWrite(() => remove(ref(this.db, DB_ROOT)));
    } else {
      this.players = [];
      this.matches = [];
      this.saveLocalCache();
      this.emit();
    }
  }

  async importJson(rawText) {
    const parsed = JSON.parse(rawText);
    const players = Array.isArray(parsed.players) ? parsed.players : mapToList(parsed.players);
    const matches = Array.isArray(parsed.matches) ? parsed.matches : mapToList(parsed.matches);
    if (!players.length && !matches.length) {
      throw new Error('JSON file does not contain valid players or matches.');
    }
    if (this.mode === 'firebase' && this.db) {
      await this._safeWrite(() =>
        set(ref(this.db, DB_ROOT), {
          players: listToMap(players),
          matches: listToMap(matches),
        })
      );
    } else {
      this.players = players;
      this.matches = matches;
      this.saveLocalCache();
      this.emit();
    }
  }

  exportJson() {
    return JSON.stringify({ players: this.players, matches: this.matches }, null, 2);
  }

  exportCsv() {
    const nameMap = Object.fromEntries(this.players.map((p) => [p.id, p.name]));
    const header = [
      'id', 'week', 'date', 'startingTeam', 'winner', 'winType', 'cardsRemaining',
      'redSpymaster', 'redOperatives', 'blueSpymaster', 'blueOperatives', 'notes',
    ];
    const rows = this.getState().matches.map((m) =>
      [
        m.id,
        m.week,
        m.date,
        m.startingTeam,
        m.winner,
        m.winType,
        m.cardsRemaining,
        nameMap[m.redSpymaster] || m.redSpymaster,
        m.redOperatives.map((id) => nameMap[id] || id).join(' | '),
        nameMap[m.blueSpymaster] || m.blueSpymaster,
        m.blueOperatives.map((id) => nameMap[id] || id).join(' | '),
        (m.notes || '').replace(/"/g, '""'),
      ]
        .map((cell) => `"${cell}"`)
        .join(',')
    );
    return [header.join(','), ...rows].join('\n');
  }
}