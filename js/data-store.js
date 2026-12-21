import {
  ref,
  onValue,
  set,
  remove,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';
import { DB_ROOT, isFirebaseConfigured } from './firebase-config.js';
import { getFirebaseServices } from './firebase-client.js';
import { createSampleSeason } from './seed-data.js';

const LOCAL_CACHE_KEY = 'codenames_intel_v2_cache';
const COLORS = [
  '#f59e0b', '#ef4444', '#3b82f6', '#10b981', '#a855f7',
  '#ec4899', '#06b6d4', '#84cc16', '#f97316', '#6366f1',
];

function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function toArray(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val.filter(Boolean);
  if (typeof val === 'object') return Object.values(val).filter(Boolean);
  return [];
}

function listToMap(list) {
  const out = {};
  for (const item of list) {
    if (item && item.id) out[item.id] = item;
  }
  return out;
}

function normalizeTeam(val) {
  return String(val || '').toLowerCase() === 'blue' ? 'Blue' : 'Red';
}

function normalizeWinType(val) {
  const s = String(val || '').toLowerCase();
  if (s.includes('assassin')) return 'Opponent Hit Assassin';
  if (s.includes('assist')) return 'Accidental Assist';
  return 'Cleared Board';
}

function encodeFirebaseKey(key) {
  return String(key ?? '').replace(/[%.#$\[\]\/]/g, (ch) =>
    `%${ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`
  );
}

function decodeFirebaseKey(key) {
  try {
    return decodeURIComponent(String(key ?? ''));
  } catch {
    return String(key ?? '');
  }
}

function encodePlayerNamesMap(map) {
  const out = {};
  for (const [tag, name] of Object.entries(map || {})) {
    const clean = String(name || '').trim();
    if (tag && clean) out[encodeFirebaseKey(tag)] = clean;
  }
  return out;
}

function normalizePayload(raw) {
  const rawPlayers = toArray(raw?.players);
  const idToName = {};
  const players = [];

  for (const p of rawPlayers) {
    if (typeof p === 'string') {
      if (p.trim() && !players.includes(p.trim())) players.push(p.trim());
    } else if (p && typeof p === 'object' && p.name) {
      if (p.id) idToName[p.id] = p.name;
      if (!players.includes(p.name)) players.push(p.name);
    }
  }

  const resolve = (v) => idToName[v] || v;

  const playerNames = {};
  if (raw?.playerNames && typeof raw.playerNames === 'object') {
    for (const [k, v] of Object.entries(raw.playerNames)) {
      const tag = resolve(decodeFirebaseKey(k));
      const clean = String(v || '').trim();
      if (tag && clean) playerNames[tag] = clean;
    }
  }

  const matches = toArray(raw?.matches).map((m, idx) => ({
    id: m.id || `g_${idx + 1}`,
    session: m.session || (m.week ? `Week ${m.week}` : 'Weekly Session'),
    date: m.date || new Date().toISOString().split('T')[0],
    startingTeam: normalizeTeam(m.startingTeam),
    winner: normalizeTeam(m.winner),
    winType: normalizeWinType(m.winType),
    cardsRemaining: Number(m.cardsRemaining) || 0,
    redSpy: resolve(m.redSpy || m.redSpymaster),
    redOps: toArray(m.redOps || m.redOperatives).map(resolve),
    blueSpy: resolve(m.blueSpy || m.blueSpymaster),
    blueOps: toArray(m.blueOps || m.blueOperatives).map(resolve),
    note: m.note ?? m.notes ?? '',
    createdAt: Number(m.createdAt) || idx + 1,
  }));

  return { players, playerNames, matches };
}

export class DataStore {
  constructor() {
    this.players = [];
    this.playerNames = {};
    this.matches = [];
    this.mode = isFirebaseConfigured() ? 'firebase' : 'local';
    this.status = this.mode === 'firebase' ? 'connecting' : 'local';
    this.listeners = new Set();
    this.db = null;
  }

  getColor(idx) {
    return COLORS[idx % COLORS.length];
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
      players: [...this.players],
      playerNames: { ...this.playerNames },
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
        JSON.stringify({ players: this.players, playerNames: this.playerNames, matches: this.matches })
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  loadLocalCache() {
    try {
      const raw = localStorage.getItem(LOCAL_CACHE_KEY);
      if (!raw) return false;
      const norm = normalizePayload(JSON.parse(raw));
      this.players = norm.players;
      this.playerNames = norm.playerNames;
      this.matches = norm.matches;
      return true;
    } catch {
      return false;
    }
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
        this.playerNames = seed.playerNames || {};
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
          const norm = normalizePayload(snap.val() || {});
          this.players = norm.players;
          this.playerNames = norm.playerNames;
          this.matches = norm.matches;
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
      console.error('Firebase init failed, falling back to local mode:', err);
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
    if (!clean) throw new Error('Agent name cannot be empty.');
    if (this.players.some((p) => p.toLowerCase() === clean.toLowerCase())) {
      throw new Error(`Agent "${clean}" already exists.`);
    }
    const nextPlayers = [...this.players, clean];
    if (this.mode === 'firebase' && this.db) {
      await this._safeWrite(() => set(ref(this.db, `${DB_ROOT}/players`), nextPlayers));
    } else {
      this.players = nextPlayers;
      this.saveLocalCache();
      this.emit();
    }
  }

  async renamePlayer(oldName, newName) {
    const clean = newName.trim();
    if (!clean) throw new Error('Name cannot be empty.');
    if (clean === oldName) return;
    if (this.players.some((p) => p.toLowerCase() === clean.toLowerCase())) {
      throw new Error(`Agent "${clean}" already exists.`);
    }

    const nextPlayers = this.players.map((p) => (p === oldName ? clean : p));
    const nextPlayerNames = { ...this.playerNames };
    if (nextPlayerNames[oldName]) {
      nextPlayerNames[clean] = nextPlayerNames[oldName];
      delete nextPlayerNames[oldName];
    }
    const nextMatches = this.matches.map((m) => ({
      ...m,
      redSpy: m.redSpy === oldName ? clean : m.redSpy,
      blueSpy: m.blueSpy === oldName ? clean : m.blueSpy,
      redOps: m.redOps.map((o) => (o === oldName ? clean : o)),
      blueOps: m.blueOps.map((o) => (o === oldName ? clean : o)),
    }));

    if (this.mode === 'firebase' && this.db) {
      await this._safeWrite(() =>
        set(ref(this.db, DB_ROOT), {
          players: nextPlayers,
          playerNames: encodePlayerNamesMap(nextPlayerNames),
          matches: listToMap(nextMatches),
        })
      );
    } else {
      this.players = nextPlayers;
      this.playerNames = nextPlayerNames;
      this.matches = nextMatches;
      this.saveLocalCache();
      this.emit();
    }
  }

  async setPlayerDisplayName(tag, displayName) {
    const clean = String(displayName || '').trim();
    if (clean.length > 30) throw new Error('Display name must be 30 characters or fewer.');
    const nextPlayerNames = { ...this.playerNames };
    if (clean) nextPlayerNames[tag] = clean;
    else delete nextPlayerNames[tag];

    if (this.mode === 'firebase' && this.db) {
      const target = ref(this.db, `${DB_ROOT}/playerNames/${encodeFirebaseKey(tag)}`);
      await this._safeWrite(() => (clean ? set(target, clean) : remove(target)));
    } else {
      this.playerNames = nextPlayerNames;
      this.saveLocalCache();
      this.emit();
    }
  }

  async removePlayer(name) {
    const nextPlayers = this.players.filter((p) => p !== name);
    const nextPlayerNames = { ...this.playerNames };
    delete nextPlayerNames[name];
    if (this.mode === 'firebase' && this.db) {
      await this._safeWrite(async () => {
        await set(ref(this.db, `${DB_ROOT}/players`), nextPlayers);
        await remove(ref(this.db, `${DB_ROOT}/playerNames/${encodeFirebaseKey(name)}`));
      });
    } else {
      this.players = nextPlayers;
      this.playerNames = nextPlayerNames;
      this.saveLocalCache();
      this.emit();
    }
  }

  async addMatch(matchInput) {
    const match = {
      ...matchInput,
      id: uid('g'),
      createdAt: Date.now(),
    };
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
    const updated = {
      ...existing,
      ...matchInput,
      id,
      createdAt: existing?.createdAt || Date.now(),
    };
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

  async loadSample() {
    const seed = createSampleSeason();
    if (this.mode === 'firebase' && this.db) {
      await this._safeWrite(() =>
        set(ref(this.db, DB_ROOT), {
          players: seed.players,
          playerNames: encodePlayerNamesMap(seed.playerNames),
          matches: listToMap(seed.matches),
        })
      );
    } else {
      this.players = seed.players;
      this.playerNames = seed.playerNames || {};
      this.matches = seed.matches;
      this.saveLocalCache();
      this.emit();
    }
  }

  async clearMatches() {
    if (this.mode === 'firebase' && this.db) {
      await this._safeWrite(() => remove(ref(this.db, `${DB_ROOT}/matches`)));
    } else {
      this.matches = [];
      this.saveLocalCache();
      this.emit();
    }
  }

  async importJson(rawText) {
    const parsed = JSON.parse(rawText);
    const norm = normalizePayload(parsed);
    if (!norm.players.length && !norm.matches.length) {
      throw new Error('JSON backup does not contain valid players or matches.');
    }
    if (this.mode === 'firebase' && this.db) {
      await this._safeWrite(() =>
        set(ref(this.db, DB_ROOT), {
          players: norm.players,
          playerNames: encodePlayerNamesMap(norm.playerNames),
          matches: listToMap(norm.matches),
        })
      );
    } else {
      this.players = norm.players;
      this.playerNames = norm.playerNames;
      this.matches = norm.matches;
      this.saveLocalCache();
      this.emit();
    }
    return norm;
  }

  exportJson() {
    return JSON.stringify(
      { players: this.players, playerNames: this.playerNames, matches: this.matches },
      null,
      2
    );
  }

  exportCsv(formatName = (n) => n, sanitizeText = (t) => t) {
    const header = 'id,session,date,startingTeam,winner,winType,cardsRemaining,redSpy,redOps,blueSpy,blueOps,note\n';
    const rows = this.getState().matches
      .map((m) =>
        [
          m.id,
          m.session,
          m.date,
          m.startingTeam,
          m.winner,
          m.winType,
          m.cardsRemaining,
          formatName(m.redSpy),
          m.redOps.map(formatName).join('|'),
          formatName(m.blueSpy),
          m.blueOps.map(formatName).join('|'),
          `"${sanitizeText(m.note || '').replace(/"/g, '""')}"`,
        ].join(',')
      )
      .join('\n');
    return header + rows;
  }
}