import { EloEngine } from './elo-engine.js';
import { MLPredictor } from './ml-predictor.js';
import { ChartManager } from './chart-manager.js';
import { showToast, openConfirm } from './ui/dom-utils.js';
import { renderOverviewTab, setOverviewSort } from './ui/overview-view.js';
import { stepRecapWeek } from './ui/weekly-recap.js';
import { renderChemistryTab } from './ui/chemistry-view.js';
import {
  renderPredictorTab,
  onPredSpyChange,
  suggestFairestSwap,
  applyFairestSwap,
  sendPredToLogger,
  runAutoBalancer,
} from './ui/predictor-view.js';
import { renderHistoryTab } from './ui/history-view.js';
import {
  renderLogTab,
  clearLoggerSlots,
  submitMatch,
  startEditMatch,
  cancelEditMatch,
  confirmDeleteMatch,
  addPlayer,
  exportJSON,
  exportCSV,
  importJSON,
  confirmLoadSample,
  confirmClearAll,
} from './ui/log-view.js';
import { openDossier, closeDossier } from './ui/dossier-drawer.js';

export class UIController {
  constructor(store, auth) {
    this.store = store;
    this.auth = auth;
    this.charts = new ChartManager();

    this.state = { players: [], playerNames: {}, matches: [], mode: 'local', status: 'local' };
    this.authState = auth.getState();
    this.engineData = null;
    this.mlModel = null;
    this._pendingAction = null;
    this._seededInitialUI = false;

    this.ui = {
      tab: 'overview',
      showGamertags: false,
      sortBy: 'overallElo',
      sortAsc: false,
      eloChartMode: 'overall',
      visibleChartPlayers: new Set(),
      recapWeek: '',
      heatmapMode: 'spyOp',
      compMinGames: 1,
      predStarting: 'Red',
      predRedSpy: '',
      predRedOps: new Set(),
      predBlueSpy: '',
      predBlueOps: new Set(),
      lastSuggestedSwap: null,
      balancerAttendees: new Set(),
      lastBalancerCards: [],
      editingMatchId: null,
      activeSlot: 'redSpy',
      logRedSpy: '',
      logRedOps: new Set(),
      logBlueSpy: '',
      logBlueOps: new Set(),
      logStarting: 'Red',
      logWinner: 'Red',
    };

    document.getElementById('log-date').value = new Date().toISOString().split('T')[0];
    this._bindStaticEvents();
  }

  _bindStaticEvents() {
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.switchTab(btn.dataset.tab));
    });

    const intelBadge = document.getElementById('intel-badge-toggle');
    if (intelBadge) {
      intelBadge.addEventListener('click', () => this.toggleGamertags());
    }

    document.getElementById('quick-log-btn').addEventListener('click', () => {
      this.requireEdit(() => this.switchTab('log'));
    });

    document.getElementById('banner-unlock-btn').addEventListener('click', () => {
      this.openPasscodeModal();
    });

    document.getElementById('auth-toggle-btn').addEventListener('click', () => {
      if (this.authState.mode === 'local') {
        showToast('Local Demo Mode is always unlocked.', 'info');
        return;
      }
      if (this.authState.canEdit) {
        openConfirm(
          'Lock Editing on This Device?',
          'Stats remain viewable. You can re-enter the group passcode anytime to unlock.',
          async () => {
            await this.auth.lock();
            showToast('Editing locked.', 'info');
          }
        );
      } else {
        this.openPasscodeModal();
      }
    });

    document.getElementById('dossier-close').addEventListener('click', () => closeDossier());
    document.getElementById('dossier-modal').addEventListener('click', (e) => {
      if (e.target.id === 'dossier-modal') closeDossier();
    });

    const closePasscode = () => {
      this._pendingAction = null;
      const modal = document.getElementById('passcode-modal');
      modal.classList.add('hidden');
      modal.classList.remove('flex');
      document.getElementById('passcode-input').value = '';
      document.getElementById('passcode-error').classList.add('hidden');
    };
    document.getElementById('passcode-close').addEventListener('click', closePasscode);
    document.getElementById('passcode-cancel').addEventListener('click', closePasscode);
    document.getElementById('passcode-modal').addEventListener('click', (e) => {
      if (e.target.id === 'passcode-modal') closePasscode();
    });

    document.getElementById('passcode-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('passcode-input');
      const errEl = document.getElementById('passcode-error');
      const btn = document.getElementById('passcode-submit');
      errEl.classList.add('hidden');
      btn.disabled = true;
      btn.textContent = 'Verifying...';

      try {
        await this.auth.unlock(input.value);
        const nextAction = this._pendingAction;
        closePasscode();
        showToast('Editing unlocked on this device!', 'success');
        if (typeof nextAction === 'function') nextAction();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Unlock';
      }
    });

    // Tab 1 controls
    document.getElementById('lb-sort-select').addEventListener('change', (e) => setOverviewSort(this, e.target.value));
    document.querySelectorAll('#tab-overview [data-sort]').forEach((th) => {
      th.addEventListener('click', () => setOverviewSort(this, th.dataset.sort));
    });
    document.querySelectorAll('[data-elomode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ui.eloChartMode = btn.dataset.elomode;
        renderOverviewTab(this);
      });
    });
    document.getElementById('recap-prev-btn').addEventListener('click', () => stepRecapWeek(this, -1));
    document.getElementById('recap-next-btn').addEventListener('click', () => stepRecapWeek(this, 1));

    // Tab 2 controls
    document.querySelectorAll('[data-hmmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ui.heatmapMode = btn.dataset.hmmode;
        renderChemistryTab(this);
      });
    });
    document.querySelectorAll('[data-compmin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ui.compMinGames = Number(btn.dataset.compmin);
        renderChemistryTab(this);
      });
    });

    // Tab 3 controls
    document.getElementById('pred-start-red').addEventListener('click', () => {
      this.ui.predStarting = 'Red';
      renderPredictorTab(this);
    });
    document.getElementById('pred-start-blue').addEventListener('click', () => {
      this.ui.predStarting = 'Blue';
      renderPredictorTab(this);
    });
    document.getElementById('pred-red-spy').addEventListener('change', () => onPredSpyChange(this, 'Red'));
    document.getElementById('pred-blue-spy').addEventListener('change', () => onPredSpyChange(this, 'Blue'));
    document.getElementById('btn-suggest-swap').addEventListener('click', () => suggestFairestSwap(this));
    document.getElementById('btn-apply-swap').addEventListener('click', () => applyFairestSwap(this));
    document.getElementById('btn-send-logger').addEventListener('click', () => sendPredToLogger(this));
    document.getElementById('btn-run-balancer').addEventListener('click', () => runAutoBalancer(this));

    // Tab 4 controls
    document.getElementById('hist-filter-session').addEventListener('change', () => renderHistoryTab(this));
    document.getElementById('hist-filter-player').addEventListener('change', () => renderHistoryTab(this));
    document.getElementById('hist-filter-wintype').addEventListener('change', () => renderHistoryTab(this));

    // Tab 5 controls
    document.getElementById('match-logger-form').addEventListener('submit', (e) => submitMatch(this, e));
    document.getElementById('cancel-edit-btn').addEventListener('click', () => cancelEditMatch(this));
    document.getElementById('btn-reset-slots').addEventListener('click', () => clearLoggerSlots(this));
    document.getElementById('log-session').addEventListener('input', (e) => {
      e.target.dataset.touched = '1';
    });
    document.querySelectorAll('[data-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ui.activeSlot = btn.dataset.slot;
        renderLogTab(this);
      });
    });
    document.getElementById('log-start-red').addEventListener('click', () => { this.ui.logStarting = 'Red'; renderLogTab(this); });
    document.getElementById('log-start-blue').addEventListener('click', () => { this.ui.logStarting = 'Blue'; renderLogTab(this); });
    document.getElementById('log-win-red').addEventListener('click', () => { this.ui.logWinner = 'Red'; renderLogTab(this); });
    document.getElementById('log-win-blue').addEventListener('click', () => { this.ui.logWinner = 'Blue'; renderLogTab(this); });

    document.getElementById('add-player-form').addEventListener('submit', (e) => addPlayer(this, e));
    document.getElementById('btn-export-json').addEventListener('click', () => exportJSON(this));
    document.getElementById('btn-export-csv').addEventListener('click', () => exportCSV(this));
    document.getElementById('input-import-json').addEventListener('change', (e) => importJSON(this, e));
    document.getElementById('btn-load-sample').addEventListener('click', () => confirmLoadSample(this));
    document.getElementById('btn-clear-all').addEventListener('click', () => confirmClearAll(this));
  }

  displayName(tag) {
    if (!tag) return '';
    if (this.ui.showGamertags) return tag;
    const mapped = this.state.playerNames?.[tag];
    if (mapped) return mapped;
    const list = this.engineData?.allPlayers || this.state.players || [];
    const idx = list.indexOf(tag);
    return idx >= 0 ? `Agent ${idx + 1}` : 'Agent';
  }

  sanitizeText(text) {
    const str = String(text ?? '');
    if (!str || this.ui.showGamertags) return str;
    const list = this.engineData?.allPlayers || this.state.players || [];
    if (!list.length) return str;
    const sortedTags = [...list].sort((a, b) => b.length - a.length);
    let out = str;
    for (const tag of sortedTags) {
      if (!tag) continue;
      const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(escaped, 'gi'), this.displayName(tag));
    }
    return out;
  }

  toggleGamertags() {
    if (this.ui.showGamertags) {
      this.ui.showGamertags = false;
      if (this.engineData) this.renderAll();
      showToast('Switched to Display Names.', 'info');
      return;
    }
    this.requireEdit(() => {
      this.ui.showGamertags = true;
      if (this.engineData) this.renderAll();
      showToast('Gamertags unlocked.', 'info');
    });
  }

  requireEdit(action) {
    if (this.authState.canEdit) action();
    else this.openPasscodeModal(action);
  }

  resetSeededUI() {
    this._seededInitialUI = false;
  }

  openDossier(name) {
    openDossier(this, name);
  }

  renderLogTab() {
    renderLogTab(this);
  }

  startEditMatch(id) {
    startEditMatch(this, id);
  }

  confirmDeleteMatch(id) {
    confirmDeleteMatch(this, id);
  }

  openPasscodeModal(onSuccess = null) {
    this._pendingAction = onSuccess;
    document.getElementById('passcode-error').classList.add('hidden');
    const modal = document.getElementById('passcode-modal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => document.getElementById('passcode-input').focus(), 40);
  }

  onAuthUpdate(nextAuth) {
    this.authState = nextAuth;
    if (!nextAuth.canEdit && this.ui.showGamertags) {
      this.ui.showGamertags = false;
      this._renderAuthButton();
      if (this.engineData) this.renderAll();
      return;
    }
    this._renderAuthButton();
    if (this.engineData) {
      renderHistoryTab(this);
      renderLogTab(this);
    }
  }

  onStoreUpdate(nextState) {
    const prevPlayers = new Set(this.state.players);
    this.state = nextState;
    this.engineData = EloEngine.compute(nextState.players, nextState.matches, (i) => this.store.getColor(i));
    this.mlModel = MLPredictor.train(this.engineData);

    const allP = this.engineData.allPlayers;
    if (!this._seededInitialUI && allP.length > 0) {
      this._seededInitialUI = true;
      this.ui.visibleChartPlayers = new Set(allP);
      this.ui.balancerAttendees = new Set(allP.slice(0, Math.min(6, allP.length)));
      this._seedPredictorDefaults(allP);
    } else {
      allP.forEach((p) => {
        if (!prevPlayers.has(p)) this.ui.visibleChartPlayers.add(p);
      });
      if (!allP.includes(this.ui.predRedSpy) || !allP.includes(this.ui.predBlueSpy)) {
        this._seedPredictorDefaults(allP);
      }
    }

    if (!this.ui.editingMatchId && this.engineData.sessions.length) {
      const lastSess = this.engineData.sessions[this.engineData.sessions.length - 1];
      const sessInput = document.getElementById('log-session');
      if (sessInput && !sessInput.dataset.touched) {
        sessInput.value = lastSess;
      }
    }

    this._renderSyncBadge();
    this._renderAuthButton();
    this.renderAll();
  }

  _seedPredictorDefaults(p) {
    if (p.length >= 6) {
      this.ui.predRedSpy = p[0];
      this.ui.predRedOps = new Set([p[1], p[2]]);
      this.ui.predBlueSpy = p[3];
      this.ui.predBlueOps = new Set([p[4], p[5]]);
    } else if (p.length >= 4) {
      this.ui.predRedSpy = p[0];
      this.ui.predRedOps = new Set([p[1]]);
      this.ui.predBlueSpy = p[2];
      this.ui.predBlueOps = new Set([p[3]]);
    }
  }

  _renderSyncBadge() {
    const pill = document.getElementById('sync-status');
    const txt = document.getElementById('sync-status-text');
    pill.classList.remove('sync-live', 'sync-local', 'sync-offline');
    if (this.state.mode === 'firebase') {
      if (this.state.status === 'live') {
        pill.classList.add('sync-live');
        txt.textContent = 'Firebase Live Sync';
      } else if (this.state.status === 'connecting') {
        pill.classList.add('sync-local');
        txt.textContent = 'Connecting...';
      } else {
        pill.classList.add('sync-offline');
        txt.textContent = 'Offline (Cached)';
      }
    } else {
      pill.classList.add('sync-local');
      txt.textContent = 'Local Demo Mode';
    }
  }

  _renderAuthButton() {
    const btn = document.getElementById('auth-toggle-btn');
    btn.classList.remove('auth-unlocked');
    if (this.authState.mode === 'local') {
      btn.textContent = 'Local Mode';
    } else if (this.authState.status === 'checking') {
      btn.textContent = 'Checking...';
    } else if (this.authState.canEdit) {
      btn.textContent = 'Unlocked (Lock)';
      btn.classList.add('auth-unlocked');
    } else {
      btn.textContent = 'Unlock Editing';
    }
  }

  renderAll() {
    this.switchTab(this.ui.tab, false);
    renderOverviewTab(this);
    renderChemistryTab(this);
    renderPredictorTab(this);
    renderHistoryTab(this);
    renderLogTab(this);
  }

  switchTab(tab, redrawCharts = true) {
    this.ui.tab = tab;
    document.querySelectorAll('.tab-panel').forEach((el) => el.classList.add('hidden'));
    document.getElementById(`tab-${tab}`).classList.remove('hidden');
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      if (btn.dataset.tab === tab) {
        btn.className = 'nav-btn px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition bg-goldIntel text-obsidian shadow';
      } else {
        btn.className = 'nav-btn px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition text-slate-300 hover:bg-surfaceElev';
      }
    });
    if (redrawCharts && this.engineData) {
      if (tab === 'overview') {
        const fmt = (n) => this.displayName(n);
        this.charts.renderEloTrajectory(this.engineData, this.ui.eloChartMode, this.ui.visibleChartPlayers, fmt);
        this.charts.renderRoleWinChart(this.engineData, fmt);
      } else if (tab === 'predictor') {
        this.charts.renderFeatureWeights(this.mlModel);
      }
    }
  }
}
