import { EloEngine } from './elo-engine.js';
import { MLPredictor } from './ml-predictor.js';
import { AutoBalancer } from './auto-balancer.js';
import { ChartManager } from './chart-manager.js';

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export class UIController {
  constructor(store, auth) {
    this.store = store;
    this.auth = auth;
    this.charts = new ChartManager();

    this.state = { players: [], matches: [], mode: 'local', status: 'local' };
    this.authState = auth.getState();
    this.engineData = null;
    this.mlModel = null;
    this._pendingAction = null;
    this._seededInitialUI = false;

    this.ui = {
      tab: 'overview',
      sortBy: 'overallElo',
      sortAsc: false,
      eloChartMode: 'overall',
      visibleChartPlayers: new Set(),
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

    document.getElementById('quick-log-btn').addEventListener('click', () => {
      this._requireEdit(() => this.switchTab('log'));
    });

    document.getElementById('banner-unlock-btn').addEventListener('click', () => {
      this.openPasscodeModal();
    });

    document.getElementById('auth-toggle-btn').addEventListener('click', () => {
      if (this.authState.mode === 'local') {
        this.showToast('Local Demo Mode is always unlocked.', 'info');
        return;
      }
      if (this.authState.canEdit) {
        this.openConfirm(
          'Lock Editing on This Device?',
          'Stats remain viewable. You can re-enter the group passcode anytime to unlock.',
          async () => {
            await this.auth.lock();
            this.showToast('Editing locked.', 'info');
          }
        );
      } else {
        this.openPasscodeModal();
      }
    });

    document.getElementById('dossier-close').addEventListener('click', () => this.closeDossier());
    document.getElementById('dossier-modal').addEventListener('click', (e) => {
      if (e.target.id === 'dossier-modal') this.closeDossier();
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
        this.showToast('Editing unlocked on this device!', 'success');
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
    document.getElementById('lb-sort-select').addEventListener('change', (e) => this.setSort(e.target.value));
    document.querySelectorAll('#tab-overview [data-sort]').forEach((th) => {
      th.addEventListener('click', () => this.setSort(th.dataset.sort));
    });
    document.querySelectorAll('[data-elomode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ui.eloChartMode = btn.dataset.elomode;
        this.renderOverviewTab();
      });
    });

    // Tab 2 controls
    document.querySelectorAll('[data-hmmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ui.heatmapMode = btn.dataset.hmmode;
        this.renderChemistryTab();
      });
    });
    document.querySelectorAll('[data-compmin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ui.compMinGames = Number(btn.dataset.compmin);
        this.renderChemistryTab();
      });
    });

    // Tab 3 controls
    document.getElementById('pred-start-red').addEventListener('click', () => {
      this.ui.predStarting = 'Red';
      this.renderPredictorTab();
    });
    document.getElementById('pred-start-blue').addEventListener('click', () => {
      this.ui.predStarting = 'Blue';
      this.renderPredictorTab();
    });
    document.getElementById('pred-red-spy').addEventListener('change', () => this.onPredSpyChange('Red'));
    document.getElementById('pred-blue-spy').addEventListener('change', () => this.onPredSpyChange('Blue'));
    document.getElementById('btn-suggest-swap').addEventListener('click', () => this.suggestFairestSwap());
    document.getElementById('btn-apply-swap').addEventListener('click', () => this.applyFairestSwap());
    document.getElementById('btn-send-logger').addEventListener('click', () => this.sendPredToLogger());
    document.getElementById('btn-run-balancer').addEventListener('click', () => this.runAutoBalancer());

    // Tab 4 controls
    document.getElementById('hist-filter-session').addEventListener('change', () => this.renderHistoryTab());
    document.getElementById('hist-filter-player').addEventListener('change', () => this.renderHistoryTab());
    document.getElementById('hist-filter-wintype').addEventListener('change', () => this.renderHistoryTab());

    // Tab 5 controls
    document.getElementById('match-logger-form').addEventListener('submit', (e) => this.submitMatch(e));
    document.getElementById('cancel-edit-btn').addEventListener('click', () => this.cancelEditMatch());
    document.getElementById('btn-reset-slots').addEventListener('click', () => this.clearLoggerSlots());
    document.getElementById('log-session').addEventListener('input', (e) => {
      e.target.dataset.touched = '1';
    });
    document.querySelectorAll('[data-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ui.activeSlot = btn.dataset.slot;
        this.renderLogTab();
      });
    });
    document.getElementById('log-start-red').addEventListener('click', () => { this.ui.logStarting = 'Red'; this.renderLogTab(); });
    document.getElementById('log-start-blue').addEventListener('click', () => { this.ui.logStarting = 'Blue'; this.renderLogTab(); });
    document.getElementById('log-win-red').addEventListener('click', () => { this.ui.logWinner = 'Red'; this.renderLogTab(); });
    document.getElementById('log-win-blue').addEventListener('click', () => { this.ui.logWinner = 'Blue'; this.renderLogTab(); });

    document.getElementById('add-player-form').addEventListener('submit', (e) => this.addPlayer(e));
    document.getElementById('btn-export-json').addEventListener('click', () => this.exportJSON());
    document.getElementById('btn-export-csv').addEventListener('click', () => this.exportCSV());
    document.getElementById('input-import-json').addEventListener('change', (e) => this.importJSON(e));
    document.getElementById('btn-load-sample').addEventListener('click', () => this.confirmLoadSample());
    document.getElementById('btn-clear-all').addEventListener('click', () => this.confirmClearAll());
  }

  _requireEdit(action) {
    if (this.authState.canEdit) action();
    else this.openPasscodeModal(action);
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
    this._renderAuthButton();
    if (this.engineData) {
      this.renderHistoryTab();
      this.renderLogTab();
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
    this.renderOverviewTab();
    this.renderChemistryTab();
    this.renderPredictorTab();
    this.renderHistoryTab();
    this.renderLogTab();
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
        this.charts.renderEloTrajectory(this.engineData, this.ui.eloChartMode, this.ui.visibleChartPlayers);
        this.charts.renderRoleWinChart(this.engineData);
      } else if (tab === 'predictor') {
        this.charts.renderFeatureWeights(this.mlModel);
      }
    }
  }

  /* ---------------- TAB 1: OVERVIEW & LEADERBOARD ---------------- */
  renderOverviewTab() {
    const s = this.engineData.summary;
    const players = Object.values(this.engineData.stats);

    document.getElementById('kpi-games').textContent = s.total;
    document.getElementById('kpi-sessions').textContent = `${this.engineData.sessions.length} Weekly Sessions`;

    const rPct = s.total ? ((s.redWins / s.total) * 100).toFixed(0) : 50;
    const bPct = s.total ? ((s.blueWins / s.total) * 100).toFixed(0) : 50;
    const stPct = s.total ? ((s.startWins / s.total) * 100).toFixed(0) : 50;
    document.getElementById('kpi-side-split').innerHTML = `<span class="text-redAgent">${rPct}%</span> <span class="text-slate-600">/</span> <span class="text-blueAgent">${bPct}%</span>`;
    document.getElementById('kpi-start-win').textContent = `9-Word Win: ${stPct}%`;

    const aPct = s.total ? ((s.assassinGames / s.total) * 100).toFixed(0) : 0;
    document.getElementById('kpi-assassin').textContent = `${aPct}%`;
    document.getElementById('kpi-assassin-count').textContent = `${s.assassinGames} Assassin finishes`;

    const byOverall = [...players].sort((a, b) => b.overallElo - a.overallElo);
    const bySpy = [...players].sort((a, b) => b.effSpyElo - a.effSpyElo);
    const byOp = [...players].sort((a, b) => b.effOpElo - a.effOpElo);

    document.getElementById('kpi-top-overall').textContent = byOverall[0]?.name || '—';
    document.getElementById('kpi-top-overall-val').textContent = byOverall[0]
      ? `${byOverall[0].overallElo} (±${byOverall[0].overallRD})`
      : '—';
    document.getElementById('kpi-top-spy').textContent = bySpy[0]?.name || '—';
    document.getElementById('kpi-top-spy-val').textContent = bySpy[0]
      ? `Eff ${bySpy[0].effSpyElo} (±${bySpy[0].spyRD})`
      : '—';

    document.getElementById('kpi-ml-phase').textContent = this.mlModel.phase;
    document.getElementById('kpi-ml-acc').textContent =
      this.mlModel.accuracy !== null ? `OOS Acc: ${this.mlModel.accuracy.toFixed(1)}%` : 'Awaiting data';

    const topDuo = this.engineData.spyOpPairs.find((d) => d.games >= 2);
    const topAssassin = [...players].filter((p) => p.games >= 3).sort((a, b) => b.assassinPct - a.assassinPct)[0];
    const supCards = [
      { title: 'Mastermind', sub: 'Top Eff. Spy Elo', val: bySpy[0]?.name || '—', meta: bySpy[0] ? `Eff ${bySpy[0].effSpyElo} (${bySpy[0].spyReliability}% conf)` : '—', cls: 'border-purple-500/35 text-purple-300' },
      { title: 'Field Ace', sub: 'Top Eff. Op Elo', val: byOp[0]?.name || '—', meta: byOp[0] ? `Eff ${byOp[0].effOpElo} (${byOp[0].opReliability}% conf)` : '—', cls: 'border-emeraldOk/35 text-emeraldOk' },
      { title: 'Dynamic Duo', sub: 'Highest Synergy Lift', val: topDuo ? `${topDuo.spy} → ${topDuo.op}` : '—', meta: topDuo ? `+${topDuo.synergyLift.toFixed(1)}% lift` : 'Need 2+ games', cls: 'border-goldIntel/35 text-goldIntel' },
      { title: 'Biggest Upset', sub: 'Single-Game Swing', val: s.biggestUpset ? `${s.biggestUpset.winner} (+${s.biggestUpset.delta})` : '—', meta: s.biggestUpset ? s.biggestUpset.match.session : '—', cls: 'border-blueAgent/35 text-blueAgent' },
      { title: 'Assassin Magnet', sub: 'Highest Assassin Loss %', val: topAssassin?.name || '—', meta: topAssassin ? `${topAssassin.assassinPct.toFixed(0)}% (${topAssassin.assassinLosses}x)` : '—', cls: 'border-slate-600 text-slate-300' },
    ];
    document.getElementById('superlatives-strip').innerHTML = supCards
      .map((c) => `
        <div class="glass-card rounded-xl p-3.5 border ${c.cls.split(' ')[0]}">
          <div class="text-[10px] font-mono uppercase tracking-wider ${c.cls.split(' ')[1]}">${c.title}</div>
          <div class="font-display font-bold text-base text-white mt-0.5 truncate">${esc(c.val)}</div>
          <div class="text-[11px] font-mono text-slate-400">${esc(c.meta)} • ${c.sub}</div>
        </div>
      `)
      .join('');

    const rankMap = {};
    byOverall.forEach((p, i) => { rankMap[p.name] = i + 1; });
    const dir = this.ui.sortAsc ? 1 : -1;
    players.sort((a, b) => {
      if (this.ui.sortBy === 'name') return dir * a.name.localeCompare(b.name);
      return dir * ((a[this.ui.sortBy] ?? -999) - (b[this.ui.sortBy] ?? -999));
    });

    const tbody = document.getElementById('leaderboard-tbody');
    if (!players.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="py-8 text-center text-slate-400">No players yet. Unlock editing and add agents or load the sample season in Tab 5.</td></tr>';
    } else {
      tbody.innerHTML = players
        .map((p) => {
          const rk = rankMap[p.name];
          const streakBadge =
            p.streak > 0
              ? `<span class="px-2 py-0.5 rounded bg-emeraldOk/15 text-emeraldOk font-mono text-[11px]">W${p.streak}</span>`
              : p.streak < 0
              ? `<span class="px-2 py-0.5 rounded bg-redAgent/15 text-redAgent font-mono text-[11px]">L${Math.abs(p.streak)}</span>`
              : '<span class="text-slate-500 font-mono">—</span>';
          const deltaCls = p.roleDelta >= 10 ? 'text-purple-300' : p.roleDelta <= -10 ? 'text-blueAgent' : 'text-slate-400';

          return `
            <tr class="hover:bg-surfaceElev/70 transition">
              <td class="py-3 px-3.5 font-mono text-xs">${rk === 1 ? '<span class="px-2 py-0.5 rounded bg-goldIntel text-obsidian font-bold">#1</span>' : '#' + rk}</td>
              <td class="py-3 px-3.5">
                <button type="button" data-dossier="${esc(p.name)}" class="flex items-center gap-2 text-left group">
                  <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${p.color}"></span>
                  <span class="font-semibold text-white group-hover:text-goldIntel underline decoration-slate-700 group-hover:decoration-goldIntel transition">${esc(p.name)}</span>
                </button>
              </td>
              <td class="py-3 px-3.5 font-mono" title="Overall RD ±${p.overallRD} | 5g Opp-Adj Form: ${p.formDelta5 >= 0 ? '+' : ''}${p.formDelta5.toFixed(1)} Elo/g">
                <span class="font-bold text-goldIntel">${p.overallElo}</span>
                <span class="text-[10px] text-slate-500 ml-1">±${p.overallRD}</span>
              </td>
              <td class="py-3 px-3.5 font-mono text-xs" title="Raw Spy Elo: ${p.spyElo} | Effective (shrunk): ${p.effSpyElo} | Reliability: ${p.spyReliability}%">
                <span class="font-bold text-purple-300">${p.spyElo}</span>
                <span class="text-[10px] text-slate-500 ml-1">±${p.spyRD}</span>
                <span class="text-slate-400 ml-1">${p.spyWins}-${p.spyLosses}</span>
              </td>
              <td class="py-3 px-3.5 font-mono text-xs" title="Raw Op Elo: ${p.opElo} | Effective (shrunk): ${p.effOpElo} | Reliability: ${p.opReliability}%">
                <span class="font-bold text-blueAgent">${p.opElo}</span>
                <span class="text-[10px] text-slate-500 ml-1">±${p.opRD}</span>
                <span class="text-slate-400 ml-1">${p.opWins}-${p.opLosses}</span>
              </td>
              <td class="py-3 px-3.5 font-mono text-xs ${deltaCls}">${p.roleDelta >= 0 ? '+' : ''}${p.roleDelta.toFixed(0)}%</td>
              <td class="py-3 px-3.5 font-mono text-xs text-slate-300" title="Regularized Assassin Risk: ${p.regAssassinPct.toFixed(1)}%">${p.assassinPct.toFixed(0)}%</td>
              <td class="py-3 px-3.5">${streakBadge}</td>
              <td class="py-3 px-3.5"><span class="px-2 py-0.5 rounded-md border text-[10px] font-mono ${p.archetype.cls}">${p.archetype.label}</span></td>
            </tr>
          `;
        })
        .join('');

      tbody.querySelectorAll('[data-dossier]').forEach((btn) => {
        btn.addEventListener('click', () => this.openDossier(btn.dataset.dossier));
      });
    }

    ['overall', 'spy', 'op'].forEach((m) => {
      const btn = document.getElementById(`elo-mode-${m}`);
      btn.className =
        this.ui.eloChartMode === m
          ? 'px-2.5 py-1 rounded-lg transition bg-goldIntel text-obsidian font-bold'
          : 'px-2.5 py-1 rounded-lg transition text-slate-400 hover:text-white';
    });

    const pillWrap = document.getElementById('chart-player-pills');
    pillWrap.innerHTML = Object.values(this.engineData.stats)
      .map((p) => {
        const on = this.ui.visibleChartPlayers.has(p.name);
        return `<button type="button" data-chartplayer="${esc(p.name)}" class="px-2 py-1 rounded-lg text-[11px] font-mono border flex items-center gap-1.5 transition ${
          on ? 'bg-slate-800 border-slate-600 text-white' : 'bg-obsidian border-slate-800 text-slate-500'
        }"><span class="w-2 h-2 rounded-full" style="background:${on ? p.color : '#475569'}"></span>${esc(p.name)}</button>`;
      })
      .join('');

    pillWrap.querySelectorAll('[data-chartplayer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const name = btn.dataset.chartplayer;
        if (this.ui.visibleChartPlayers.has(name)) this.ui.visibleChartPlayers.delete(name);
        else this.ui.visibleChartPlayers.add(name);
        this.renderOverviewTab();
      });
    });

    if (this.ui.tab === 'overview') {
      this.charts.renderEloTrajectory(this.engineData, this.ui.eloChartMode, this.ui.visibleChartPlayers);
      this.charts.renderRoleWinChart(this.engineData);
    }
  }

  setSort(field) {
    if (this.ui.sortBy === field) this.ui.sortAsc = !this.ui.sortAsc;
    else {
      this.ui.sortBy = field;
      this.ui.sortAsc = field === 'name';
    }
    const sel = document.getElementById('lb-sort-select');
    if ([...sel.options].some((o) => o.value === field)) sel.value = field;
    this.renderOverviewTab();
  }

  /* ---------------- TAB 2: COMPOSITIONS & HEATMAP ---------------- */
  renderChemistryTab() {
    ['spyOp', 'opOp', 'teammates', 'rivals'].forEach((m) => {
      const btn = document.getElementById(`hm-btn-${m}`);
      if (!btn) return;
      btn.className =
        this.ui.heatmapMode === m
          ? 'px-3 py-1.5 rounded-lg transition bg-goldIntel text-obsidian font-bold'
          : 'px-3 py-1.5 rounded-lg transition text-slate-400 hover:text-white';
    });
    [1, 2, 3].forEach((n) => {
      const btn = document.getElementById(`comp-min-${n}`);
      btn.className =
        this.ui.compMinGames === n
          ? 'px-2.5 py-1 rounded-lg transition bg-goldIntel text-obsidian font-bold'
          : 'px-2.5 py-1 rounded-lg transition text-slate-400 hover:text-white';
    });

    const sub = document.getElementById('heatmap-subtitle');
    if (this.ui.heatmapMode === 'spyOp') {
      sub.textContent = 'Rows = Spymaster, Columns = Operative. Hover any cell for W-L record and Synergy Lift.';
    } else if (this.ui.heatmapMode === 'opOp') {
      sub.textContent = 'Win % when Row Agent and Column Agent play together as Operatives. Hover for Op ↔ Op Synergy Lift.';
    } else if (this.ui.heatmapMode === 'teammates') {
      sub.textContent = 'Win % when Row Agent and Column Agent play on the same team (any role).';
    } else {
      sub.textContent = 'Head-to-Head Win % of Row Agent when facing Column Agent as an opponent.';
    }

    const players = this.engineData.allPlayers;
    const container = document.getElementById('chemistry-heatmap-container');
    if (!players.length) {
      container.innerHTML = '<div class="p-6 text-center text-slate-400 text-xs">No player data available.</div>';
    } else {
      let html = '<table class="w-full border-collapse text-center font-mono text-xs"><thead><tr><th class="p-2 text-left text-slate-500 text-[10px] uppercase">Row \\ Col</th>';
      players.forEach((c) => { html += `<th class="p-2 text-slate-300 font-semibold">${esc(c)}</th>`; });
      html += '</tr></thead><tbody>';

      players.forEach((r) => {
        html += `<tr><td class="p-2 text-left font-semibold text-white whitespace-nowrap">${esc(r)}</td>`;
        players.forEach((c) => {
          if (r === c) {
            html += '<td class="p-1.5"><div class="h-10 rounded-lg bg-obsidian/60 border border-slate-800/60 flex items-center justify-center text-slate-700">—</div></td>';
            return;
          }
          let rec = null;
          let tooltip = '';
          if (this.ui.heatmapMode === 'spyOp') {
            rec = this.engineData.spyOpMap[`${r}→${c}`];
            if (rec) {
              const wp = (rec.wins / rec.games) * 100;
              const base = ((this.engineData.stats[r]?.spyWinPct ?? 50) + (this.engineData.stats[c]?.opWinPct ?? 50)) / 2;
              const lift = wp - base;
              tooltip = `${r} (Spy) → ${c} (Op): ${rec.wins}W-${rec.losses}L (${wp.toFixed(0)}%) | Lift: ${lift >= 0 ? '+' : ''}${lift.toFixed(1)}%`;
            }
          } else if (this.ui.heatmapMode === 'opOp') {
            rec = this.engineData.opPairMap[`${r}||${c}`];
            if (rec) {
              const wp = (rec.wins / rec.games) * 100;
              const base = ((this.engineData.stats[r]?.opWinPct ?? 50) + (this.engineData.stats[c]?.opWinPct ?? 50)) / 2;
              const lift = wp - base;
              tooltip = `${r} + ${c} (Ops): ${rec.wins}W-${rec.losses}L (${wp.toFixed(0)}%) | Op Lift: ${lift >= 0 ? '+' : ''}${lift.toFixed(1)}%`;
            }
          } else if (this.ui.heatmapMode === 'teammates') {
            rec = this.engineData.teammateMap[`${r}||${c}`];
            if (rec) tooltip = `${r} + ${c} Teammates: ${rec.wins}W-${rec.losses}L (${((rec.wins / rec.games) * 100).toFixed(0)}%)`;
          } else {
            rec = this.engineData.rivalMap[`${r}||${c}`];
            if (rec) tooltip = `${r} vs ${c}: ${rec.wins}W-${rec.losses}L (${((rec.wins / rec.games) * 100).toFixed(0)}%)`;
          }

          if (!rec || rec.games === 0) {
            html += '<td class="p-1.5"><div class="h-10 rounded-lg bg-obsidian/40 border border-slate-800/40 flex items-center justify-center text-slate-600 text-[10px]">·</div></td>';
          } else {
            const wp = (rec.wins / rec.games) * 100;
            let bg = 'bg-slate-800/70 text-slate-200 border-slate-700';
            if (wp >= 70) bg = 'bg-emeraldOk/30 text-emerald-200 border-emeraldOk/50';
            else if (wp >= 55) bg = 'bg-emeraldOk/15 text-emerald-300 border-emeraldOk/30';
            else if (wp <= 30) bg = 'bg-redAgent/30 text-red-200 border-redAgent/50';
            else if (wp <= 45) bg = 'bg-redAgent/15 text-red-300 border-redAgent/30';

            html += `<td class="p-1.5"><div title="${esc(tooltip)}" class="h-10 rounded-lg border ${bg} flex flex-col items-center justify-center cursor-help transition hover:scale-105">
              <span class="font-bold leading-none">${wp.toFixed(0)}%</span>
              <span class="text-[9px] opacity-75 mt-0.5">${rec.wins}-${rec.losses}</span>
            </div></td>`;
          }
        });
        html += '</tr>';
      });
      html += '</tbody></table>';
      container.innerHTML = html;
    }

    const eligibleDuos = this.engineData.spyOpPairs.filter((d) => d.games >= 2);
    const bestDuos = eligibleDuos.slice(0, 4);
    const worstDuos = [...eligibleDuos].reverse().slice(0, 4);

    const renderDuoCard = (d) => `
      <div class="p-3 rounded-xl bg-obsidian border border-slate-800 flex items-center justify-between gap-2">
        <div>
          <div class="text-xs font-semibold text-white">
            <span class="text-purple-300 font-mono">SPY:</span> ${esc(d.spy)} <span class="text-slate-500">→</span> ${esc(d.op)}
          </div>
          <div class="text-[11px] font-mono text-slate-400 mt-0.5">${d.wins}W-${d.losses}L (${d.winPct.toFixed(0)}%)</div>
        </div>
        <span class="px-2.5 py-1 rounded-lg text-xs font-mono font-bold ${d.synergyLift >= 0 ? 'bg-emeraldOk/15 text-emeraldOk' : 'bg-redAgent/15 text-redAgent'}">
          ${d.synergyLift >= 0 ? '+' : ''}${d.synergyLift.toFixed(1)}%
        </span>
      </div>
    `;
    document.getElementById('best-duos-list').innerHTML = bestDuos.length ? bestDuos.map(renderDuoCard).join('') : '<div class="text-xs text-slate-500">Need 2+ games per pair.</div>';
    document.getElementById('worst-duos-list').innerHTML = worstDuos.length ? worstDuos.map(renderDuoCard).join('') : '<div class="text-xs text-slate-500">Need 2+ games per pair.</div>';

    const comps = this.engineData.exactComps.filter((c) => c.games >= this.ui.compMinGames);
    document.getElementById('exact-compositions-tbody').innerHTML = comps.length
      ? comps
          .map((c) => `
            <tr class="hover:bg-surfaceElev/60 transition">
              <td class="py-3 px-4">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="px-2 py-0.5 rounded text-[11px] font-mono font-bold gold-badge">SPY: ${esc(c.spy)}</span>
                  <span class="text-slate-500">→</span>
                  ${c.ops.map((o) => `<span class="px-2 py-0.5 rounded bg-slate-800 text-slate-200 text-xs">${esc(o)}</span>`).join('')}
                </div>
              </td>
              <td class="py-3 px-4 font-mono">${c.games}</td>
              <td class="py-3 px-4 font-mono">${c.wins}W-${c.losses}L</td>
              <td class="py-3 px-4 font-mono font-bold text-white">${c.winPct.toFixed(1)}%</td>
              <td class="py-3 px-4 font-mono text-slate-300">${c.avgCardsLeft.toFixed(1)}</td>
              <td class="py-3 px-4 font-mono font-semibold ${c.synergyLift >= 0 ? 'text-emeraldOk' : 'text-redAgent'}">${c.synergyLift >= 0 ? '+' : ''}${c.synergyLift.toFixed(1)}%</td>
            </tr>
          `)
          .join('')
      : `<tr><td colspan="6" class="py-6 text-center text-slate-500 text-xs">No exact lineups match ${this.ui.compMinGames}+ games.</td></tr>`;
  }

  /* ---------------- TAB 3: PREDICTOR & AUTO-BALANCER ---------------- */
  renderPredictorTab() {
    const players = this.engineData.allPlayers;
    const rSel = document.getElementById('pred-red-spy');
    const bSel = document.getElementById('pred-blue-spy');
    if (!players.includes(this.ui.predRedSpy)) this.ui.predRedSpy = players[0] || '';
    if (!players.includes(this.ui.predBlueSpy)) this.ui.predBlueSpy = players[1] || '';

    const spyOptLabel = (p) => {
      const st = this.engineData.stats[p];
      return st ? `${esc(p)} (Eff Spy ${st.effSpyElo} | ±${st.spyRD})` : esc(p);
    };

    rSel.innerHTML = players
      .map((p) => `<option value="${esc(p)}" ${p === this.ui.predRedSpy ? 'selected' : ''}>${spyOptLabel(p)}</option>`)
      .join('');
    bSel.innerHTML = players
      .map((p) => `<option value="${esc(p)}" ${p === this.ui.predBlueSpy ? 'selected' : ''}>${spyOptLabel(p)}</option>`)
      .join('');

    document.getElementById('pred-start-red').className =
      this.ui.predStarting === 'Red'
        ? 'px-2.5 py-1 rounded-lg text-[11px] font-mono border bg-redAgent text-white border-redAgent font-bold'
        : 'px-2.5 py-1 rounded-lg text-[11px] font-mono border bg-obsidian text-slate-400 border-slate-700';
    document.getElementById('pred-start-blue').className =
      this.ui.predStarting === 'Blue'
        ? 'px-2.5 py-1 rounded-lg text-[11px] font-mono border bg-blueAgent text-white border-blueAgent font-bold'
        : 'px-2.5 py-1 rounded-lg text-[11px] font-mono border bg-obsidian text-slate-400 border-slate-700';

    const renderOpChips = (team, containerId) => {
      const el = document.getElementById(containerId);
      el.innerHTML = players
        .map((p) => {
          const disabled = p === this.ui.predRedSpy || p === this.ui.predBlueSpy;
          const active = team === 'Red' ? this.ui.predRedOps.has(p) : this.ui.predBlueOps.has(p);
          const activeCls = team === 'Red' ? 'bg-redAgent text-white border-redAgent' : 'bg-blueAgent text-white border-blueAgent';
          const cls = disabled
            ? 'bg-slate-900/40 border-slate-800 text-slate-600 cursor-not-allowed'
            : active
            ? activeCls
            : 'bg-obsidian border-slate-700 text-slate-300 hover:border-slate-500';
          const st = this.engineData.stats[p];
          const tip = st ? `Eff Op ${st.effOpElo} (±${st.opRD}) | Form ${st.formDelta5 >= 0 ? '+' : ''}${st.formDelta5.toFixed(1)}` : '';
          return `<button type="button" title="${tip}" ${disabled ? 'disabled' : ''} data-predop="${esc(p)}" class="px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition ${cls}">${esc(p)}</button>`;
        })
        .join('');

      el.querySelectorAll('[data-predop]').forEach((btn) => {
        btn.addEventListener('click', () => this.togglePredOp(team, btn.dataset.predop));
      });
    };
    renderOpChips('Red', 'pred-red-ops');
    renderOpChips('Blue', 'pred-blue-ops');

    // Walk-Forward Diagnostics + Tier-2 Gate + Pure Joint-Elo Baseline
    const elo = this.mlModel.eloBaseline || {};
    const gateEl = document.getElementById('diag-gate');
    if (gateEl) gateEl.textContent = `Tier-2 Gate: ${this.mlModel.tier2GatePct}%`;
    document.getElementById('diag-lambda').textContent = `Auto λ: ${this.mlModel.bestLambda.toFixed(1)}`;
    document.getElementById('diag-phase-badge').textContent = `${this.mlModel.phase} (${this.mlModel.sampleSize} Games)`;
    document.getElementById('diag-samples').textContent = `${this.mlModel.evalCount} / ${this.mlModel.sampleSize}`;
    document.getElementById('diag-acc').textContent = this.mlModel.accuracy !== null ? `${this.mlModel.accuracy.toFixed(1)}%` : '—';
    document.getElementById('diag-brier').textContent = this.mlModel.brier !== null ? this.mlModel.brier.toFixed(3) : '—';
    document.getElementById('diag-logloss').textContent = this.mlModel.logLoss !== null ? this.mlModel.logLoss.toFixed(3) : '—';

    document.getElementById('diag-elo-acc').textContent = `Pure Elo: ${elo.accuracy != null ? elo.accuracy.toFixed(1) + '%' : '—'}`;
    document.getElementById('diag-elo-brier').textContent = `Pure Elo: ${elo.brier != null ? elo.brier.toFixed(3) : '—'}`;
    document.getElementById('diag-elo-logloss').textContent = `Pure Elo: ${elo.logLoss != null ? elo.logLoss.toFixed(3) : '—'}`;

    const balWrap = document.getElementById('balancer-player-chips');
    balWrap.innerHTML = players
      .map((p) => {
        const on = this.ui.balancerAttendees.has(p);
        return `<button type="button" data-balp="${esc(p)}" class="px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
          on ? 'bg-goldIntel text-obsidian border-goldIntel' : 'bg-obsidian border-slate-700 text-slate-300'
        }">${esc(p)}</button>`;
      })
      .join('');
    balWrap.querySelectorAll('[data-balp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = btn.dataset.balp;
        if (this.ui.balancerAttendees.has(p)) this.ui.balancerAttendees.delete(p);
        else if (this.ui.balancerAttendees.size < 10) this.ui.balancerAttendees.add(p);
        this.renderPredictorTab();
      });
    });

    this.updatePredictionUI();
    if (this.ui.tab === 'predictor') this.charts.renderFeatureWeights(this.mlModel);
  }

  onPredSpyChange(team) {
    if (team === 'Red') {
      this.ui.predRedSpy = document.getElementById('pred-red-spy').value;
      this.ui.predRedOps.delete(this.ui.predRedSpy);
      this.ui.predBlueOps.delete(this.ui.predRedSpy);
    } else {
      this.ui.predBlueSpy = document.getElementById('pred-blue-spy').value;
      this.ui.predBlueOps.delete(this.ui.predBlueSpy);
      this.ui.predRedOps.delete(this.ui.predBlueSpy);
    }
    document.getElementById('fairest-swap-box').classList.add('hidden');
    this.renderPredictorTab();
  }

  togglePredOp(team, p) {
    if (team === 'Red') {
      if (this.ui.predRedOps.has(p)) this.ui.predRedOps.delete(p);
      else if (this.ui.predRedOps.size < 3) {
        this.ui.predBlueOps.delete(p);
        this.ui.predRedOps.add(p);
      }
    } else {
      if (this.ui.predBlueOps.has(p)) this.ui.predBlueOps.delete(p);
      else if (this.ui.predBlueOps.size < 3) {
        this.ui.predRedOps.delete(p);
        this.ui.predBlueOps.add(p);
      }
    }
    document.getElementById('fairest-swap-box').classList.add('hidden');
    this.renderPredictorTab();
  }

  updatePredictionUI() {
    const rOps = Array.from(this.ui.predRedOps);
    const bOps = Array.from(this.ui.predBlueOps);
    const warn = document.getElementById('pred-warning');

    if (!this.ui.predRedSpy || !this.ui.predBlueSpy || this.ui.predRedSpy === this.ui.predBlueSpy || !rOps.length || !bOps.length) {
      warn.textContent = 'Select distinct Spymasters and at least 1 Operative per side.';
      warn.classList.remove('hidden');
      return;
    }
    warn.classList.add('hidden');

    const res = this.mlModel.predict(this.ui.predRedSpy, rOps, this.ui.predBlueSpy, bOps, this.ui.predStarting);
    const rPct = (res.redProb * 100).toFixed(1);
    const bPct = (res.blueProb * 100).toFixed(1);
    const ciPct = (res.ciHalf * 100).toFixed(1);

    document.getElementById('pred-red-pct').textContent = `${rPct}%`;
    document.getElementById('pred-blue-pct').textContent = `${bPct}%`;
    document.getElementById('pred-red-ci').textContent = `95% CI: ${(res.ciLow * 100).toFixed(0)}%–${(res.ciHigh * 100).toFixed(0)}% (±${ciPct}%)`;
    document.getElementById('pred-blue-ci').textContent = `95% CI: ${((1 - res.ciHigh) * 100).toFixed(0)}%–${((1 - res.ciLow) * 100).toFixed(0)}% (±${ciPct}%)`;
    document.getElementById('pred-bar-red').style.width = `${rPct}%`;
    document.getElementById('pred-bar-blue').style.width = `${bPct}%`;

    const diff = Math.abs(res.redProb - 0.5) * 100;
    document.getElementById('pred-summary-pill').textContent =
      diff < 3 ? 'Coin-Flip (~50/50)' : res.redProb > 0.5 ? `Red Edge (+${diff.toFixed(1)}%)` : `Blue Edge (+${diff.toFixed(1)}%)`;

    const confLabel = res.lineupConfidence >= 70 ? 'High' : res.lineupConfidence >= 40 ? 'Moderate' : 'Low Sample';
    const dampPct = Math.round((1 - res.kappa) * 100);
    const confEl = document.getElementById('pred-confidence-pill');
    if (confEl) {
      confEl.textContent = `Lineup Conf: ${res.lineupConfidence}% (${confLabel}) • RD Dampening: ${dampPct}%`;
    }

    document.getElementById('pred-factors-waterfall').innerHTML = res.contributions
      .map((f) => {
        const shift = (f.val * 24).toFixed(1);
        const isRed = f.val > 0.015;
        const isBlue = f.val < -0.015;
        const badge = isRed ? `Red +${shift}%` : isBlue ? `Blue +${Math.abs(shift)}%` : 'Neutral';
        const cls = isRed
          ? 'text-redAgent bg-redAgent/10 border-redAgent/30'
          : isBlue
          ? 'text-blueAgent bg-blueAgent/10 border-blueAgent/30'
          : 'text-slate-400 bg-slate-800 border-slate-700';
        return `
          <div class="p-3 rounded-xl bg-obsidian border border-slate-800 flex flex-col justify-between gap-2">
            <div class="text-xs font-semibold text-white">${f.name}</div>
            <div class="flex items-center justify-between">
              <span class="px-2 py-0.5 rounded text-[11px] font-mono border ${cls}">${badge}</span>
              <span class="text-[10px] font-mono text-slate-500">${f.val >= 0 ? '+' : ''}${f.val.toFixed(2)}</span>
            </div>
          </div>
        `;
      })
      .join('');
  }

  suggestFairestSwap() {
    const rOps = Array.from(this.ui.predRedOps);
    const bOps = Array.from(this.ui.predBlueOps);
    if (!this.ui.predRedSpy || !this.ui.predBlueSpy || !rOps.length || !bOps.length) return;

    let best = null;
    const currDiff = Math.abs(
      this.mlModel.predict(this.ui.predRedSpy, rOps, this.ui.predBlueSpy, bOps, this.ui.predStarting).redProb - 0.5
    );

    const testSwap = (rSpy, ro, bSpy, bo, desc) => {
      const p = this.mlModel.predict(rSpy, ro, bSpy, bo, this.ui.predStarting).redProb;
      const d = Math.abs(p - 0.5);
      if (d < currDiff && (!best || d < best.diff)) {
        best = { rSpy, rOps: ro, bSpy, bOps: bo, redProb: p, diff: d, desc };
      }
    };

    testSwap(this.ui.predBlueSpy, rOps, this.ui.predRedSpy, bOps, `Swap Spymasters (${this.ui.predRedSpy} ↔ ${this.ui.predBlueSpy})`);
    rOps.forEach((ro, i) => {
      bOps.forEach((bo, j) => {
        const newR = [...rOps];
        newR[i] = bo;
        const newB = [...bOps];
        newB[j] = ro;
        testSwap(this.ui.predRedSpy, newR, this.ui.predBlueSpy, newB, `Swap Operatives (${ro} ↔ ${bo})`);
      });
    });

    const box = document.getElementById('fairest-swap-box');
    if (!best) {
      this.showToast('This matchup is already as balanced as any single swap allows!', 'info');
      box.classList.add('hidden');
      return;
    }
    this.ui.lastSuggestedSwap = best;
    document.getElementById('fairest-swap-text').innerHTML = `<strong>Suggested Swap:</strong> ${esc(best.desc)} → Shifts odds to <strong>Red ${(best.redProb * 100).toFixed(1)}% / Blue ${((1 - best.redProb) * 100).toFixed(1)}%</strong>.`;
    box.classList.remove('hidden');
  }

  applyFairestSwap() {
    if (!this.ui.lastSuggestedSwap) return;
    const s = this.ui.lastSuggestedSwap;
    this.ui.predRedSpy = s.rSpy;
    this.ui.predRedOps = new Set(s.rOps);
    this.ui.predBlueSpy = s.bSpy;
    this.ui.predBlueOps = new Set(s.bOps);
    document.getElementById('fairest-swap-box').classList.add('hidden');
    this.renderPredictorTab();
    this.showToast('Applied fairest swap!', 'success');
  }

  sendPredToLogger() {
    const load = () => {
      this.ui.logRedSpy = this.ui.predRedSpy;
      this.ui.logRedOps = new Set(this.ui.predRedOps);
      this.ui.logBlueSpy = this.ui.predBlueSpy;
      this.ui.logBlueOps = new Set(this.ui.predBlueOps);
      this.ui.logStarting = this.ui.predStarting;
      this.renderLogTab();
      this.switchTab('log');
      this.showToast('Lineup loaded into Match Logger!', 'success');
    };
    this._requireEdit(load);
  }

  runAutoBalancer() {
    const attendees = Array.from(this.ui.balancerAttendees).filter((p) => this.engineData.stats[p]);
    if (attendees.length < 4 || attendees.length > 10) {
      this.showToast('Select between 4 and 10 attendees.', 'warning');
      return;
    }
    const lastMatch = this.engineData.sortedMatches[this.engineData.sortedMatches.length - 1] || null;
    const opts = {
      avoidSpies: document.getElementById('bal-avoid-spies').checked,
      avoidMates: document.getElementById('bal-avoid-mates').checked,
    };
    const res = AutoBalancer.generate(attendees, this.mlModel, lastMatch, opts);
    const cards = res.fairest.map((c, i) => ({ ...c, label: `Fairest #${i + 1}`, cls: 'border-emeraldOk/35 text-emeraldOk' }));
    if (res.rivalry) cards.push({ ...res.rivalry, label: 'High-Variance Rivalry', cls: 'border-goldIntel/40 text-goldIntel' });
    this.ui.lastBalancerCards = cards;

    const container = document.getElementById('balancer-results');
    if (!cards.length) {
      container.innerHTML = '<div class="col-span-2 text-xs text-amber-400">No valid splits found with current constraints. Try unchecking a constraint.</div>';
      return;
    }
    container.innerHTML = cards
      .map((c, idx) => `
        <div class="p-4 rounded-xl bg-obsidian border ${c.cls.split(' ')[0]} space-y-2.5 flex flex-col justify-between">
          <div>
            <div class="flex items-center justify-between mb-2">
              <span class="text-[11px] font-mono font-bold uppercase ${c.cls.split(' ')[1]}">${c.label}</span>
              <span class="text-xs font-mono text-white">Red ${(c.redProb * 100).toFixed(1)}% / Blue ${((1 - c.redProb) * 100).toFixed(1)}%</span>
            </div>
            <div class="text-xs text-slate-300"><span class="text-redAgent font-mono font-bold">RED:</span> <strong>${esc(c.rSpy)}</strong> (Spy) + ${c.rOps.map(esc).join(', ')}</div>
            <div class="text-xs text-slate-300 mt-1"><span class="text-blueAgent font-mono font-bold">BLUE:</span> <strong>${esc(c.bSpy)}</strong> (Spy) + ${c.bOps.map(esc).join(', ')}</div>
          </div>
          <button type="button" data-balcard="${idx}" class="w-full py-2 rounded-lg bg-slate-800 hover:bg-goldIntel hover:text-obsidian text-xs font-semibold text-goldIntel transition">
            Play &amp; Log This Matchup →
          </button>
        </div>
      `)
      .join('');

    container.querySelectorAll('[data-balcard]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = this.ui.lastBalancerCards[Number(btn.dataset.balcard)];
        if (!c) return;
        this._requireEdit(() => {
          this.ui.logRedSpy = c.rSpy;
          this.ui.logRedOps = new Set(c.rOps);
          this.ui.logBlueSpy = c.bSpy;
          this.ui.logBlueOps = new Set(c.bOps);
          this.ui.logStarting = 'Red';
          this.renderLogTab();
          this.switchTab('log');
          this.showToast('Balanced matchup loaded into Logger!', 'success');
        });
      });
    });
  }

  /* ---------------- TAB 4: MATCH HISTORY & RECAPS ---------------- */
  renderHistoryTab() {
    const sessSel = document.getElementById('hist-filter-session');
    const playSel = document.getElementById('hist-filter-player');
    const prevSess = sessSel.value || 'ALL';
    const prevPlay = playSel.value || 'ALL';
    const canEdit = this.authState.canEdit;

    sessSel.innerHTML =
      '<option value="ALL">All Sessions</option>' +
      this.engineData.sessions.map((s) => `<option value="${esc(s)}" ${s === prevSess ? 'selected' : ''}>${esc(s)}</option>`).join('');
    playSel.innerHTML =
      '<option value="ALL">All Players</option>' +
      this.engineData.allPlayers.map((p) => `<option value="${esc(p)}" ${p === prevPlay ? 'selected' : ''}>${esc(p)}</option>`).join('');

    const fSess = sessSel.value;
    const fPlay = playSel.value;
    const fWin = document.getElementById('hist-filter-wintype').value;

    const filtered = [...this.engineData.sortedMatches].reverse().filter((m) => {
      if (fSess !== 'ALL' && (m.session || 'Unassigned') !== fSess) return false;
      if (fWin !== 'ALL' && m.winType !== fWin) return false;
      if (fPlay !== 'ALL') {
        const roster = [m.redSpy, ...m.redOps, m.blueSpy, ...m.blueOps];
        if (!roster.includes(fPlay)) return false;
      }
      return true;
    });

    document.getElementById('hist-count-badge').textContent = `${filtered.length} Operations`;

    const banner = document.getElementById('session-recap-banner');
    if (fSess !== 'ALL' && filtered.length > 0) {
      const netDelta = {};
      let maxSwing = { delta: 0, winner: '' };
      filtered.forEach((m) => {
        const meta = this.engineData.matchMeta[m.id] || { redDelta: 0, blueDelta: 0 };
        [m.redSpy, ...m.redOps].forEach((p) => { netDelta[p] = (netDelta[p] || 0) + meta.redDelta; });
        [m.blueSpy, ...m.blueOps].forEach((p) => { netDelta[p] = (netDelta[p] || 0) + meta.blueDelta; });
        const sw = Math.abs(meta.redDelta);
        if (sw > maxSwing.delta) maxSwing = { delta: sw, winner: m.winner };
      });
      const mvp = Object.entries(netDelta).sort((a, b) => b[1] - a[1])[0];
      banner.classList.remove('hidden');
      banner.innerHTML = `
        <div><div class="text-[10px] font-mono uppercase text-goldIntel">${esc(fSess)} MVP</div><div class="text-base font-bold text-white">${mvp ? `${esc(mvp[0])} (${mvp[1] >= 0 ? '+' : ''}${mvp[1]} Elo)` : '—'}</div></div>
        <div><div class="text-[10px] font-mono uppercase text-slate-400">Games Played</div><div class="text-base font-mono font-bold text-white">${filtered.length} Matches</div></div>
        <div><div class="text-[10px] font-mono uppercase text-slate-400">Biggest Swing</div><div class="text-base font-mono font-bold text-emeraldOk">+${maxSwing.delta} Elo (${maxSwing.winner})</div></div>
      `;
    } else {
      banner.classList.add('hidden');
    }

    const list = document.getElementById('history-cards-list');
    if (!filtered.length) {
      list.innerHTML = '<div class="glass-card rounded-2xl p-8 text-center text-slate-400 text-sm">No matches match the selected filters.</div>';
      return;
    }

    list.innerHTML = filtered
      .map((m) => {
        const meta = this.engineData.matchMeta[m.id] || { redDelta: 0, blueDelta: 0 };
        const rD = `${meta.redDelta >= 0 ? '+' : ''}${meta.redDelta}`;
        const bD = `${meta.blueDelta >= 0 ? '+' : ''}${meta.blueDelta}`;
        const winBadge =
          m.winner === 'Red'
            ? '<span class="px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-redAgent/20 text-redAgent border border-redAgent/40">RED WIN</span>'
            : '<span class="px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-blueAgent/20 text-blueAgent border border-blueAgent/40">BLUE WIN</span>';
        const wtBadge =
          m.winType === 'Opponent Hit Assassin'
            ? '<span class="px-2 py-0.5 rounded text-[11px] font-mono assassin-badge">☠ Assassin</span>'
            : `<span class="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-800 text-slate-300">${esc(m.winType)}</span>`;

        return `
          <div class="glass-card rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div class="space-y-2 flex-1">
              <div class="flex flex-wrap items-center gap-2 text-xs">
                <span class="px-2 py-0.5 rounded bg-obsidian border border-slate-700 font-mono text-goldIntel">${esc(m.session || 'Session')}</span>
                <span class="font-mono text-slate-400">${esc(m.date)}</span>
                ${winBadge}
                ${wtBadge}
                <span class="font-mono text-[11px] text-slate-400">Cards Left: ${m.cardsRemaining ?? 0}</span>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="font-mono font-bold text-redAgent">RED (${rD})</span>
                  ${m.startingTeam === 'Red' ? '<span class="px-1.5 py-0.5 rounded bg-redAgent/15 text-redAgent text-[10px] font-mono">9w</span>' : ''}
                  <span class="px-1.5 py-0.5 rounded gold-badge font-mono">♛ ${esc(m.redSpy)}</span>
                  <span class="text-slate-300">${m.redOps.map(esc).join(', ')}</span>
                </div>
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="font-mono font-bold text-blueAgent">BLUE (${bD})</span>
                  ${m.startingTeam === 'Blue' ? '<span class="px-1.5 py-0.5 rounded bg-blueAgent/15 text-blueAgent text-[10px] font-mono">9w</span>' : ''}
                  <span class="px-1.5 py-0.5 rounded gold-badge font-mono">♛ ${esc(m.blueSpy)}</span>
                  <span class="text-slate-300">${m.blueOps.map(esc).join(', ')}</span>
                </div>
              </div>
              ${m.note ? `<p class="text-xs text-slate-400 italic">"${esc(m.note)}"</p>` : ''}
            </div>
            ${canEdit ? `
              <div class="flex items-center gap-2 self-end lg:self-center">
                <button type="button" data-editmatch="${esc(m.id)}" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono transition">Edit</button>
                <button type="button" data-delmatch="${esc(m.id)}" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-redAgent/20 hover:text-redAgent text-slate-400 text-xs font-mono transition">Delete</button>
              </div>
            ` : ''}
          </div>
        `;
      })
      .join('');

    list.querySelectorAll('[data-editmatch]').forEach((btn) => {
      btn.addEventListener('click', () => this.startEditMatch(btn.dataset.editmatch));
    });
    list.querySelectorAll('[data-delmatch]').forEach((btn) => {
      btn.addEventListener('click', () => this.confirmDeleteMatch(btn.dataset.delmatch));
    });
  }

  /* ---------------- TAB 5: LOG MATCH & ROSTER ---------------- */
  renderLogTab() {
    const canEdit = this.authState.canEdit;

    document.getElementById('log-lock-banner').classList.toggle('hidden', canEdit);
    document.getElementById('logger-form-card').classList.toggle('readonly-dim', !canEdit);
    document.getElementById('roster-card').classList.toggle('readonly-dim', !canEdit);
    document.getElementById('wrap-import-json').classList.toggle('hidden', !canEdit);
    document.getElementById('btn-load-sample').classList.toggle('hidden', !canEdit);
    document.getElementById('btn-clear-all').classList.toggle('hidden', !canEdit);

    ['redSpy', 'redOps', 'blueSpy', 'blueOps'].forEach((s) => {
      const btn = document.getElementById(`slot-btn-${s}`);
      btn.className =
        this.ui.activeSlot === s
          ? 'slot-btn p-2.5 rounded-xl border text-left transition bg-surfaceElev border-goldIntel ring-1 ring-goldIntel'
          : 'slot-btn p-2.5 rounded-xl border text-left transition bg-surface border-slate-800 hover:border-slate-600';
    });

    document.getElementById('slot-val-redSpy').textContent = this.ui.logRedSpy || '—';
    document.getElementById('slot-val-redOps').textContent = this.ui.logRedOps.size ? Array.from(this.ui.logRedOps).join(', ') : '—';
    document.getElementById('slot-val-blueSpy').textContent = this.ui.logBlueSpy || '—';
    document.getElementById('slot-val-blueOps').textContent = this.ui.logBlueOps.size ? Array.from(this.ui.logBlueOps).join(', ') : '—';

    const pool = document.getElementById('logger-player-pool');
    pool.innerHTML = this.state.players
      .map((p) => {
        let tag = '';
        let cls = 'bg-surface border-slate-700 text-slate-200 hover:border-goldIntel';
        if (p === this.ui.logRedSpy) { tag = ' (R-Spy)'; cls = 'bg-redAgent text-white border-redAgent'; }
        else if (this.ui.logRedOps.has(p)) { tag = ' (R-Op)'; cls = 'bg-redAgent/30 text-red-200 border-redAgent/60'; }
        else if (p === this.ui.logBlueSpy) { tag = ' (B-Spy)'; cls = 'bg-blueAgent text-white border-blueAgent'; }
        else if (this.ui.logBlueOps.has(p)) { tag = ' (B-Op)'; cls = 'bg-blueAgent/30 text-blue-200 border-blueAgent/60'; }
        return `<button type="button" data-poolplayer="${esc(p)}" class="px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${cls}">${esc(p)}${tag}</button>`;
      })
      .join('');

    pool.querySelectorAll('[data-poolplayer]').forEach((btn) => {
      btn.addEventListener('click', () => this.assignPlayerToActiveSlot(btn.dataset.poolplayer));
    });

    const styleToggle = (id, active, colorCls) => {
      document.getElementById(id).className = active
        ? `py-2 rounded-xl border text-xs font-bold transition ${colorCls}`
        : 'py-2 rounded-xl border text-xs font-bold transition bg-obsidian text-slate-400 border-slate-700';
    };
    styleToggle('log-start-red', this.ui.logStarting === 'Red', 'bg-redAgent text-white border-redAgent');
    styleToggle('log-start-blue', this.ui.logStarting === 'Blue', 'bg-blueAgent text-white border-blueAgent');
    styleToggle('log-win-red', this.ui.logWinner === 'Red', 'bg-redAgent text-white border-redAgent');
    styleToggle('log-win-blue', this.ui.logWinner === 'Blue', 'bg-blueAgent text-white border-blueAgent');

    const rosterEl = document.getElementById('roster-manager-list');
    rosterEl.innerHTML = this.state.players
      .map((p) => {
        const games = this.engineData.stats[p]?.games || 0;
        const color = this.engineData.stats[p]?.color || '#f59e0b';
        return `
          <div class="flex items-center justify-between gap-2 p-2 rounded-xl bg-obsidian border border-slate-800 text-xs">
            <div class="flex items-center gap-2 min-w-0">
              <span class="w-2 h-2 rounded-full shrink-0" style="background:${color}"></span>
              <span class="font-semibold text-white truncate">${esc(p)}</span>
              <span class="font-mono text-[10px] text-slate-500">(${games}g)</span>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" data-rename="${esc(p)}" class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-mono">Rename</button>
              ${games === 0 ? `<button type="button" data-remove="${esc(p)}" class="px-2 py-1 rounded bg-redAgent/15 text-redAgent text-[10px] font-mono">Remove</button>` : ''}
            </div>
          </div>
        `;
      })
      .join('');

    rosterEl.querySelectorAll('[data-rename]').forEach((btn) => {
      btn.addEventListener('click', () => this.promptRenamePlayer(btn.dataset.rename));
    });
    rosterEl.querySelectorAll('[data-remove]').forEach((btn) => {
      btn.addEventListener('click', () => this.removePlayer(btn.dataset.remove));
    });
  }

  assignPlayerToActiveSlot(p) {
    const wasInSame =
      (this.ui.activeSlot === 'redSpy' && this.ui.logRedSpy === p) ||
      (this.ui.activeSlot === 'blueSpy' && this.ui.logBlueSpy === p) ||
      (this.ui.activeSlot === 'redOps' && this.ui.logRedOps.has(p)) ||
      (this.ui.activeSlot === 'blueOps' && this.ui.logBlueOps.has(p));

    if (this.ui.logRedSpy === p) this.ui.logRedSpy = '';
    if (this.ui.logBlueSpy === p) this.ui.logBlueSpy = '';
    this.ui.logRedOps.delete(p);
    this.ui.logBlueOps.delete(p);

    if (!wasInSame) {
      if (this.ui.activeSlot === 'redSpy') { this.ui.logRedSpy = p; this.ui.activeSlot = 'redOps'; }
      else if (this.ui.activeSlot === 'blueSpy') { this.ui.logBlueSpy = p; this.ui.activeSlot = 'blueOps'; }
      else if (this.ui.activeSlot === 'redOps') this.ui.logRedOps.add(p);
      else if (this.ui.activeSlot === 'blueOps') this.ui.logBlueOps.add(p);
    }
    this.renderLogTab();
  }

  clearLoggerSlots() {
    this.ui.logRedSpy = '';
    this.ui.logBlueSpy = '';
    this.ui.logRedOps.clear();
    this.ui.logBlueOps.clear();
    this.ui.activeSlot = 'redSpy';
    this.renderLogTab();
  }

  async submitMatch(e) {
    e.preventDefault();
    const rOps = Array.from(this.ui.logRedOps);
    const bOps = Array.from(this.ui.logBlueOps);
    if (!this.ui.logRedSpy || !this.ui.logBlueSpy || !rOps.length || !bOps.length) {
      this.showToast('Assign both Spymasters and at least 1 Operative per team.', 'error');
      return;
    }

    const payload = {
      session: document.getElementById('log-session').value.trim() || 'Weekly Session',
      date: document.getElementById('log-date').value,
      startingTeam: this.ui.logStarting,
      winner: this.ui.logWinner,
      winType: document.getElementById('log-win-type').value,
      cardsRemaining: Number(document.getElementById('log-cards-left').value) || 0,
      redSpy: this.ui.logRedSpy,
      redOps: rOps,
      blueSpy: this.ui.logBlueSpy,
      blueOps: bOps,
      note: document.getElementById('log-note').value.trim(),
    };

    try {
      if (this.ui.editingMatchId) {
        await this.store.updateMatch(this.ui.editingMatchId, payload);
        this.cancelEditMatch(false);
        this.showToast('Match updated & synced live!', 'success');
      } else {
        await this.store.addMatch(payload);
        document.getElementById('log-note').value = '';
        this.clearLoggerSlots();
        this.showToast('Match recorded, synced & ML retrained!', 'success');
      }
    } catch (err) {
      this.showToast(err.message, 'error');
    }
  }

  startEditMatch(id) {
    const m = this.state.matches.find((x) => x.id === id);
    if (!m) return;
    this.ui.editingMatchId = id;
    this.ui.logRedSpy = m.redSpy;
    this.ui.logRedOps = new Set(m.redOps);
    this.ui.logBlueSpy = m.blueSpy;
    this.ui.logBlueOps = new Set(m.blueOps);
    this.ui.logStarting = m.startingTeam;
    this.ui.logWinner = m.winner;

    const sessInput = document.getElementById('log-session');
    sessInput.value = m.session || '';
    sessInput.dataset.touched = '1';
    document.getElementById('log-date').value = m.date;
    document.getElementById('log-win-type').value = m.winType;
    document.getElementById('log-cards-left').value = m.cardsRemaining ?? 0;
    document.getElementById('log-note').value = m.note || '';
    document.getElementById('logger-heading').textContent = `Editing Match (${m.session})`;
    document.getElementById('logger-submit-btn').textContent = 'Save Match Changes';
    document.getElementById('cancel-edit-btn').classList.remove('hidden');

    this.renderLogTab();
    this.switchTab('log');
  }

  cancelEditMatch(rerender = true) {
    this.ui.editingMatchId = null;
    delete document.getElementById('log-session').dataset.touched;
    document.getElementById('logger-heading').textContent = 'Click-to-Assign Match Logger';
    document.getElementById('logger-submit-btn').textContent = 'Record Match & Sync Live';
    document.getElementById('cancel-edit-btn').classList.add('hidden');
    if (rerender) this.renderLogTab();
  }

  confirmDeleteMatch(id) {
    this.openConfirm(
      'Delete Match?',
      'This removes the match from Firebase and recalculates all historical Elo ratings and ML weights.',
      async () => {
        try {
          await this.store.deleteMatch(id);
          this.showToast('Match deleted.', 'info');
        } catch (err) {
          this.showToast(err.message, 'error');
        }
      }
    );
  }

  async addPlayer(e) {
    e.preventDefault();
    const input = document.getElementById('new-player-input');
    const name = input.value.trim();
    if (!name) return;
    try {
      await this.store.addPlayer(name);
      input.value = '';
      this.showToast(`Agent "${name}" added!`, 'success');
    } catch (err) {
      this.showToast(err.message, 'warning');
    }
  }

  promptRenamePlayer(oldName) {
    this.openConfirm(
      `Rename "${oldName}"?`,
      `Enter a new name below to update "${oldName}" across all match history:`,
      async () => {
        const inp = document.getElementById('rename-inline-input');
        const newName = inp ? inp.value.trim() : '';
        if (!newName || newName === oldName) return;
        try {
          if (this.ui.visibleChartPlayers.has(oldName)) {
            this.ui.visibleChartPlayers.delete(oldName);
            this.ui.visibleChartPlayers.add(newName);
          }
          await this.store.renamePlayer(oldName, newName);
          this.showToast(`Renamed "${oldName}" to "${newName}".`, 'success');
        } catch (err) {
          this.showToast(err.message, 'error');
        }
      },
      `<input id="rename-inline-input" type="text" value="${esc(oldName)}" maxlength="24" class="w-full mt-3 bg-obsidian border border-slate-600 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-goldIntel" />`
    );
  }

  async removePlayer(name) {
    try {
      await this.store.removePlayer(name);
      this.ui.visibleChartPlayers.delete(name);
      this.showToast(`Removed "${name}".`, 'info');
    } catch (err) {
      this.showToast(err.message, 'error');
    }
  }

  /* ---------------- PLAYER DOSSIER SLIDE-OVER ---------------- */
  openDossier(name) {
    const p = this.engineData.stats[name];
    if (!p) return;

    document.getElementById('dossier-avatar').textContent = name.charAt(0).toUpperCase();
    document.getElementById('dossier-avatar').style.backgroundColor = p.color;
    document.getElementById('dossier-name').textContent = name;
    const arch = document.getElementById('dossier-archetype');
    arch.textContent = p.archetype.label;
    arch.className = `px-2.5 py-0.5 rounded-lg text-xs font-mono border ${p.archetype.cls}`;
    const formStr = `${p.formDelta5 >= 0 ? '+' : ''}${p.formDelta5.toFixed(1)} Elo/g`;
    document.getElementById('dossier-subtitle').textContent = `${p.games} Games • Peak ${p.peakElo} • 5g Form ${formStr} • Streak ${p.streak >= 0 ? 'W' + p.streak : 'L' + Math.abs(p.streak)}`;

    document.getElementById('dossier-elo-overall').textContent = p.overallElo;
    document.getElementById('dossier-rec-overall').textContent = `${p.wins}W-${p.losses}L (${p.winPct.toFixed(0)}%)`;
    document.getElementById('dossier-rd-overall').textContent = `RD ±${p.overallRD}`;

    document.getElementById('dossier-elo-spy').textContent = p.spyElo;
    document.getElementById('dossier-rec-spy').textContent = `${p.spyWins}W-${p.spyLosses}L`;
    document.getElementById('dossier-rd-spy').textContent = `Eff ${p.effSpyElo} • ±${p.spyRD} (${p.spyReliability}%)`;

    document.getElementById('dossier-elo-op').textContent = p.opElo;
    document.getElementById('dossier-rec-op').textContent = `${p.opWins}W-${p.opLosses}L`;
    document.getElementById('dossier-rd-op').textContent = `Eff ${p.effOpElo} • ±${p.opRD} (${p.opReliability}%)`;

    document.getElementById('dossier-spy-pct').textContent = p.spyWinPct !== null ? `${p.spyWinPct.toFixed(1)}%` : '—';
    document.getElementById('dossier-op-pct').textContent = p.opWinPct !== null ? `${p.opWinPct.toFixed(1)}%` : '—';
    document.getElementById('dossier-spy-bar').style.width = `${p.spyWinPct ?? 0}%`;
    document.getElementById('dossier-op-bar').style.width = `${p.opWinPct ?? 0}%`;

    document.getElementById('dossier-assassin-telemetry').innerHTML = `
      <span>☠ Assassin Losses: <strong class="text-white">${p.assassinLosses}</strong> (${p.assassinPct.toFixed(0)}% raw • <strong class="text-goldIntel">${p.regAssassinPct.toFixed(1)}%</strong> reg)</span>
      <span>Spy: <strong>${p.assassinSpyLosses}</strong> • Op: <strong>${p.assassinOpLosses}</strong></span>
    `;

    const mates = Object.values(this.engineData.teammateMap)
      .filter((m) => m.a === name && m.games >= 2)
      .sort((a, b) => b.wins / b.games - a.wins / a.games);
    const rivals = Object.values(this.engineData.rivalMap)
      .filter((r) => r.a === name && r.games >= 2)
      .sort((a, b) => b.wins / b.games - a.wins / a.games);

    const intelCard = (label, rec, accent) => `
      <div class="glass-card rounded-xl p-3">
        <div class="text-[10px] font-mono uppercase text-slate-400">${label}</div>
        <div class="font-display font-bold text-base ${accent} mt-0.5">${rec ? esc(rec.b) : '—'}</div>
        <div class="text-[11px] font-mono text-slate-400">${rec ? `${rec.wins}W-${rec.losses}L (${((rec.wins / rec.games) * 100).toFixed(0)}%)` : 'Need 2+ games'}</div>
      </div>
    `;
    document.getElementById('dossier-chemistry-grid').innerHTML =
      intelCard('Best Partner', mates[0], 'text-emeraldOk') +
      intelCard('Toughest Partner', mates.length > 1 ? mates[mates.length - 1] : null, 'text-amber-300') +
      intelCard('Favorite Victim', rivals[0], 'text-goldIntel') +
      intelCard('Nemesis', rivals.length > 1 ? rivals[rivals.length - 1] : null, 'text-redAgent');

    const recent = [...p.matchLog].reverse().slice(0, 6);
    document.getElementById('dossier-recent-matches').innerHTML = recent
      .map((r) => `
        <div class="p-2.5 rounded-xl bg-surface border border-slate-800 flex items-center justify-between text-xs">
          <div>
            <span class="font-mono text-slate-400">${esc(r.match.session)}</span> •
            <span class="${r.team === 'Red' ? 'text-redAgent' : 'text-blueAgent'} font-semibold">${r.team} ${r.role}</span>
          </div>
          <div class="font-mono font-bold ${r.won ? 'text-emeraldOk' : 'text-redAgent'}">
            ${r.won ? 'WIN' : 'LOSS'} (${r.delta >= 0 ? '+' : ''}${r.delta})
          </div>
        </div>
      `)
      .join('');

    const modal = document.getElementById('dossier-modal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    this.charts.renderDossierChart(p);
  }

  closeDossier() {
    const modal = document.getElementById('dossier-modal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  /* ---------------- DATA EXPORT / IMPORT / RESET ---------------- */
  exportJSON() {
    this._downloadFile(
      `codenames-intel-v2-${new Date().toISOString().split('T')[0]}.json`,
      this.store.exportJson(),
      'application/json'
    );
    this.showToast('JSON exported!', 'success');
  }

  exportCSV() {
    this._downloadFile(
      `codenames-matches-${new Date().toISOString().split('T')[0]}.csv`,
      this.store.exportCsv(),
      'text/csv'
    );
    this.showToast('CSV exported!', 'success');
  }

  async importJSON(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const norm = await this.store.importJson(await file.text());
      this._seededInitialUI = false;
      this.showToast(`Imported & synced ${norm.matches.length} matches!`, 'success');
    } catch (err) {
      this.showToast(err.message || 'Invalid JSON backup file.', 'error');
    } finally {
      e.target.value = '';
    }
  }

  confirmLoadSample() {
    this.openConfirm(
      'Load 32-Game Sample Season?',
      'This replaces your current Firebase/local data with the 8-week, 8-player sample season.',
      async () => {
        try {
          this._seededInitialUI = false;
          await this.store.loadSample();
          this.showToast('32-game sample season loaded & synced!', 'success');
        } catch (err) {
          this.showToast(err.message, 'error');
        }
      }
    );
  }

  confirmClearAll() {
    this.openConfirm(
      'Clear All Matches?',
      'Wipes all recorded matches while keeping your player roster so you can start a fresh season.',
      async () => {
        try {
          await this.store.clearMatches();
          this.showToast('All matches cleared.', 'info');
        } catch (err) {
          this.showToast(err.message, 'error');
        }
      }
    );
  }

  _downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  /* ---------------- TOAST & CONFIRM MODAL ---------------- */
  showToast(msg, type = 'info') {
    const c = document.getElementById('toast-container');
    const styles = {
      success: 'border-emeraldOk/50 bg-[#0e211b] text-emerald-200',
      error: 'border-redAgent/50 bg-[#241215] text-red-200',
      warning: 'border-goldIntel/50 bg-[#241c0e] text-amber-200',
      info: 'border-slate-600 bg-surface text-slate-200',
    };
    const el = document.createElement('div');
    el.className = `pointer-events-auto px-4 py-3 rounded-xl border shadow-xl text-xs font-medium transition-all ${styles[type] || styles.info}`;
    el.textContent = msg;
    c.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 300);
    }, 3200);
  }

  openConfirm(title, msg, onOk, extraHtml = '') {
    const modal = document.getElementById('confirm-modal');
    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-message').innerHTML = esc(msg) + extraHtml;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    const close = () => {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    };
    document.getElementById('confirm-cancel').onclick = close;
    document.getElementById('confirm-ok').onclick = async () => {
      await onOk();
      close();
    };
  }
}
