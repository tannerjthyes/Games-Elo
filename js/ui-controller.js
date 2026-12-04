import { EloEngine } from './elo-engine.js';
import { MLPredictor } from './ml-predictor.js';
import { AutoBalancer } from './auto-balancer.js';
import { ChartManager } from './chart-manager.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pct(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  return `${Math.round(v * 100)}%`;
}

export class UIController {
  constructor(store, auth) {
    this.store = store;
    this.auth = auth;
    this.charts = new ChartManager();
    this.state = { players: [], matches: [], mode: 'local', status: 'local' };
    this.authState = auth.getState();
    this.analysis = null;
    this.model = null;
    this._pendingAction = null;

    this.ui = {
      activeTab: 'overview',
      eloMode: 'overall',
      sortKey: 'overallElo',
      sortDir: 'desc',
      chartPlayers: null,
      matrixMode: 'spyOp',
      minGames: 2,
      historyWeek: 'all',
      historyPlayer: 'all',
      historyWinType: 'all',
      predSlot: 'redSpy',
      predLineup: { redSpy: null, redOps: [], blueSpy: null, blueOps: [], startingTeam: 'red' },
      balancerAttendees: new Set(),
      avoidRepeatSpy: true,
      avoidRepeatTeam: false,
      loggerSlot: 'redSpy',
      editingMatchId: null,
      loggerDraft: this._blankDraft(),
    };

    this._bindGlobalEvents();
  }

  _blankDraft() {
    const today = new Date().toISOString().slice(0, 10);
    const maxWeek = this.state?.matches?.reduce((m, x) => Math.max(m, Number(x.week) || 1), 1) || 1;
    return {
      week: maxWeek,
      date: today,
      startingTeam: 'red',
      winner: 'red',
      winType: 'normal',
      cardsRemaining: 2,
      redSpy: null,
      redOps: [],
      blueSpy: null,
      blueOps: [],
      notes: '',
    };
  }

  _bindGlobalEvents() {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.switchTab(btn.dataset.tab));
    });

    document.getElementById('quick-log-btn').addEventListener('click', () => {
      const goLog = () => {
        this.ui.editingMatchId = null;
        this.ui.loggerDraft = this._blankDraft();
        this.switchTab('logger');
      };
      if (this.authState.canEdit) goLog();
      else this.openPasscodeModal(goLog);
    });

    document.getElementById('auth-toggle-btn').addEventListener('click', async () => {
      if (this.authState.mode === 'local') {
        this.toast('Local Demo Mode is always unlocked.');
        return;
      }
      if (this.authState.canEdit) {
        if (!confirm('Lock editing on this device? You can re-enter the passcode anytime.')) return;
        await this.auth.lock();
        this.toast('Editing locked.');
      } else {
        this.openPasscodeModal();
      }
    });

    // Dossier modal
    document.getElementById('dossier-close').addEventListener('click', () => {
      document.getElementById('dossier-modal').classList.add('hidden');
    });
    document.getElementById('dossier-modal').addEventListener('click', (e) => {
      if (e.target.id === 'dossier-modal') e.target.classList.add('hidden');
    });

    // Passcode modal
    const closePasscode = () => {
      this._pendingAction = null;
      document.getElementById('passcode-modal').classList.add('hidden');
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
      const submitBtn = document.getElementById('passcode-submit');

      errEl.classList.add('hidden');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Verifying...';

      try {
        await this.auth.unlock(input.value);
        const nextAction = this._pendingAction;
        closePasscode();
        this.toast('Editing unlocked for this device!');
        if (typeof nextAction === 'function') nextAction();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Unlock';
      }
    });
  }

  openPasscodeModal(onSuccess = null) {
    this._pendingAction = onSuccess;
    document.getElementById('passcode-error').classList.add('hidden');
    document.getElementById('passcode-modal').classList.remove('hidden');
    setTimeout(() => document.getElementById('passcode-input').focus(), 40);
  }

  toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.add('hidden'), 3000);
  }

  switchTab(tabId) {
    this.ui.activeTab = tabId;
    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tabId);
    });
    document.querySelectorAll('.tab-panel').forEach((p) => {
      p.classList.toggle('active', p.id === `tab-${tabId}`);
    });
    this.renderActiveTab();
  }

  onAuthUpdate(nextAuth) {
    this.authState = nextAuth;
    this._renderAuthButton();
    if (this.ui.activeTab === 'history' || this.ui.activeTab === 'logger') {
      this.renderActiveTab();
    }
  }

  onStoreUpdate(nextState) {
    this.state = nextState;
    this.analysis = EloEngine.compute(nextState.players, nextState.matches);
    this.model = MLPredictor.train(nextState.players, nextState.matches);

    if (!this.ui.chartPlayers && nextState.players.length) {
      this.ui.chartPlayers = new Set(nextState.players.map((p) => p.id));
    }
    if (this.ui.balancerAttendees.size === 0 && nextState.players.length >= 4) {
      nextState.players.slice(0, 6).forEach((p) => this.ui.balancerAttendees.add(p.id));
    }
    this._seedDefaultPredictorLineup();
    this._renderSyncBadge();
    this._renderAuthButton();
    this.renderActiveTab();
  }

  _seedDefaultPredictorLineup() {
    const ids = this.state.players.map((p) => p.id);
    const L = this.ui.predLineup;
    const valid = (id) => id && ids.includes(id);
    if (!valid(L.redSpy) || !valid(L.blueSpy) || !L.redOps.length || !L.blueOps.length) {
      if (ids.length >= 4) {
        this.ui.predLineup = {
          redSpy: ids[0],
          redOps: [ids[1]],
          blueSpy: ids[2],
          blueOps: [ids[3]],
          startingTeam: 'red',
        };
      }
    }
  }

  _renderAuthButton() {
    const btn = document.getElementById('auth-toggle-btn');
    btn.classList.remove('auth-unlocked');
    if (this.authState.mode === 'local') {
      btn.textContent = 'Local Mode';
    } else if (this.authState.status === 'checking') {
      btn.textContent = 'Checking Access...';
    } else if (this.authState.canEdit) {
      btn.textContent = 'Unlocked (Lock)';
      btn.classList.add('auth-unlocked');
    } else {
      btn.textContent = 'Unlock Editing';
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
        txt.textContent = 'Connecting to Firebase...';
      } else {
        pill.classList.add('sync-offline');
        txt.textContent = 'Firebase Offline (Cached)';
      }
    } else {
      pill.classList.add('sync-local');
      txt.textContent = 'Local Demo Mode';
    }
  }

  renderActiveTab() {
    if (!this.analysis) return;
    if (this.ui.activeTab === 'overview') this.renderOverview();
    if (this.ui.activeTab === 'matrix') this.renderMatrix();
    if (this.ui.activeTab === 'predictor') this.renderPredictor();
    if (this.ui.activeTab === 'history') this.renderHistory();
    if (this.ui.activeTab === 'logger') this.renderLogger();
  }

  /* ===================== TAB 1: OVERVIEW ===================== */
  renderOverview() {
    const a = this.analysis;
    const m = this.model;
    const topPlayer = [...a.playerStats].sort((x, y) => y.overallElo - x.overallElo)[0];
    const redPct = a.totalGames ? Math.round((a.redWins / a.totalGames) * 100) : 50;
    const assassinPct = a.totalGames ? Math.round((a.assassinGames / a.totalGames) * 100) : 0;

    const sortedPlayers = [...a.playerStats].sort((x, y) => {
      const k = this.ui.sortKey;
      const vx = x[k] ?? -1;
      const vy = y[k] ?? -1;
      return this.ui.sortDir === 'desc' ? vy - vx : vx - vy;
    });

    const sup = a.superlatives;
    const nameOf = (id) => a.statsById[id]?.name || id;

    const container = document.getElementById('tab-overview');
    container.innerHTML = `
      <div class="grid grid-kpi">
        <div class="card">
          <div class="kpi-label">Logged Games</div>
          <div class="kpi-value">${a.totalGames}</div>
          <div class="kpi-meta">${a.sessions.length} weekly sessions</div>
        </div>
        <div class="card">
          <div class="kpi-label">Red vs Blue Split</div>
          <div class="kpi-value">${redPct}% / ${100 - redPct}%</div>
          <div class="split-bar">
            <div class="split-red" style="width:${redPct}%"></div>
            <div class="split-blue" style="width:${100 - redPct}%"></div>
          </div>
          <div class="kpi-meta">${a.redWins} Red · ${a.blueWins} Blue</div>
        </div>
        <div class="card">
          <div class="kpi-label">#1 Overall Elo</div>
          <div class="kpi-value">${topPlayer ? esc(topPlayer.name) : '—'}</div>
          <div class="kpi-meta">${topPlayer ? `${topPlayer.overallElo} Elo · ${pct(topPlayer.winPct)} WR` : 'No games yet'}</div>
        </div>
        <div class="card">
          <div class="kpi-label">Assassin Finishes</div>
          <div class="kpi-value">${assassinPct}%</div>
          <div class="kpi-meta">${a.assassinGames} of ${a.totalGames} matches</div>
        </div>
        <div class="card">
          <div class="kpi-label">Predictor Status</div>
          <div class="kpi-value">${m.status}</div>
          <div class="kpi-meta">${m.accuracy !== null ? `Backtest Acc: ${pct(m.accuracy)}` : 'Need 6+ games'}</div>
        </div>
      </div>

      <div class="grid grid-3 section-gap">
        <div class="card">
          <div class="kpi-label">Mastermind (Top Spy Elo)</div>
          <div class="kpi-value" style="font-size:1.15rem">${sup.mastermind ? esc(sup.mastermind.name) : '—'}</div>
          <div class="kpi-meta">${sup.mastermind ? `${sup.mastermind.spyElo} Spy Elo (${sup.mastermind.spyWins}-${sup.mastermind.spyGames - sup.mastermind.spyWins})` : 'Min 3 Spymaster games'}</div>
        </div>
        <div class="card">
          <div class="kpi-label">Field Ace (Top Op Elo)</div>
          <div class="kpi-value" style="font-size:1.15rem">${sup.fieldAce ? esc(sup.fieldAce.name) : '—'}</div>
          <div class="kpi-meta">${sup.fieldAce ? `${sup.fieldAce.opElo} Op Elo (${sup.fieldAce.opWins}-${sup.fieldAce.opGames - sup.fieldAce.opWins})` : 'Min 3 Operative games'}</div>
        </div>
        <div class="card">
          <div class="kpi-label">Dynamic Duo (Spy → Op)</div>
          <div class="kpi-value" style="font-size:1.15rem">${sup.dynamicDuo ? `${esc(nameOf(sup.dynamicDuo.spyId))} → ${esc(nameOf(sup.dynamicDuo.opId))}` : '—'}</div>
          <div class="kpi-meta">${sup.dynamicDuo ? `${pct(sup.dynamicDuo.winPct)} WR (${sup.dynamicDuo.wins}-${sup.dynamicDuo.games - sup.dynamicDuo.wins})` : 'Min 3 games together'}</div>
        </div>
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h3 class="card-title">Agent Leaderboard &amp; Role Splits</h3>
            <p class="card-sub">Click any agent name to open their full dossier. Click column headers to sort.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Agent</th>
                <th data-sort="overallElo">Overall Elo</th>
                <th data-sort="spyElo">Spy Elo</th>
                <th data-sort="opElo">Op Elo</th>
                <th data-sort="winPct">Overall W-L</th>
                <th data-sort="spyWinPct">Spymaster Split</th>
                <th data-sort="opWinPct">Operative Split</th>
                <th>Streak</th>
                <th>Archetype</th>
              </tr>
            </thead>
            <tbody>
              ${sortedPlayers.map((p, idx) => `
                <tr>
                  <td class="mono">${idx + 1}</td>
                  <td><button class="link-btn" data-dossier="${esc(p.id)}">${esc(p.name)}</button></td>
                  <td class="mono"><strong>${p.overallElo}</strong></td>
                  <td class="mono">${p.spyElo}</td>
                  <td class="mono">${p.opElo}</td>
                  <td class="mono">${p.wins}-${p.losses} (${pct(p.winPct)})</td>
                  <td class="mono">${p.spyGames ? `${p.spyWins}-${p.spyGames - p.spyWins} (${pct(p.spyWinPct)})` : '—'}</td>
                  <td class="mono">${p.opGames ? `${p.opWins}-${p.opGames - p.opWins} (${pct(p.opWinPct)})` : '—'}</td>
                  <td class="mono ${p.streak >= 0 ? 'pos' : 'neg'}">${p.streak > 0 ? `W${p.streak}` : p.streak < 0 ? `L${Math.abs(p.streak)}` : '—'}</td>
                  <td><span class="badge">${esc(p.archetype)}</span></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="grid grid-2 section-gap">
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Elo Trajectory Over Season</h3>
            <div class="pill-group">
              ${['overall', 'spy', 'op'].map((mode) => `
                <button class="pill ${this.ui.eloMode === mode ? 'active' : ''}" data-elomode="${mode}">
                  ${mode === 'overall' ? 'Overall' : mode === 'spy' ? 'Spymaster' : 'Operative'}
                </button>
              `).join('')}
            </div>
          </div>
          <div class="pill-group" style="margin-bottom:10px">
            ${a.playerStats.map((p) => `
              <button class="pill ${this.ui.chartPlayers?.has(p.id) ? 'active' : ''}" data-chartplayer="${esc(p.id)}">
                ${esc(p.name)}
              </button>
            `).join('')}
          </div>
          <div class="chart-box"><canvas id="chart-elo"></canvas></div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Spymaster vs. Operative Win %</h3>
          </div>
          <div class="chart-box"><canvas id="chart-roles"></canvas></div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-sort]').forEach((th) => {
      th.addEventListener('click', () => {
        const key = th.dataset.sort;
        this.ui.sortDir = this.ui.sortKey === key && this.ui.sortDir === 'desc' ? 'asc' : 'desc';
        this.ui.sortKey = key;
        this.renderOverview();
      });
    });

    container.querySelectorAll('[data-dossier]').forEach((btn) => {
      btn.addEventListener('click', () => this.openDossier(btn.dataset.dossier));
    });

    container.querySelectorAll('[data-elomode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ui.eloMode = btn.dataset.elomode;
        this.renderOverview();
      });
    });

    container.querySelectorAll('[data-chartplayer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.chartplayer;
        if (this.ui.chartPlayers.has(id)) this.ui.chartPlayers.delete(id);
        else this.ui.chartPlayers.add(id);
        this.renderOverview();
      });
    });

    this.charts.renderEloTrajectory('chart-elo', a, this.ui.eloMode, this.ui.chartPlayers);
    this.charts.renderRoleComparison('chart-roles', a);
  }

  /* ===================== TAB 2: COMPOSITIONS & MATRIX ===================== */
  renderMatrix() {
    const a = this.analysis;
    const nameOf = (id) => a.statsById[id]?.name || id;
    const players = a.playerStats;

    const comps = a.compositions
      .filter((c) => c.games >= this.ui.minGames)
      .sort((x, y) => y.winPct - x.winPct || y.games - x.games);

    const pairs = a.spyOpPairs
      .filter((p) => p.games >= this.ui.minGames)
      .sort((x, y) => y.synergyLift - x.synergyLift || y.winPct - x.winPct);

    const cellFor = (rowId, colId) => {
      if (rowId === colId) return { text: '—', bg: 'transparent' };
      let rec = null;
      if (this.ui.matrixMode === 'spyOp') rec = a.spyOpMap.get(`${rowId}::${colId}`);
      else if (this.ui.matrixMode === 'teammates') rec = a.teammateMap.get([rowId, colId].sort().join('__'));
      else rec = a.h2hMap.get(`${rowId}::${colId}`);

      if (!rec || rec.games === 0) return { text: '·', bg: 'transparent' };
      const wr = rec.wins / rec.games;
      const bg =
        wr >= 0.65
          ? 'rgba(34, 197, 94, 0.28)'
          : wr <= 0.35
          ? 'rgba(229, 72, 77, 0.28)'
          : 'rgba(234, 179, 8, 0.16)';
      return { text: `${Math.round(wr * 100)}% (${rec.games})`, bg };
    };

    const container = document.getElementById('tab-matrix');
    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Player × Player Chemistry Heatmap</h3>
            <p class="card-sub">Row vs. Column win rate and sample size.</p>
          </div>
          <div class="pill-group">
            ${[
              ['spyOp', 'Spy (Row) → Op (Col)'],
              ['teammates', 'All Teammates'],
              ['h2h', 'Head-to-Head (Row vs Col)'],
            ].map(([m, label]) => `
              <button class="pill ${this.ui.matrixMode === m ? 'active' : ''}" data-mmode="${m}">${label}</button>
            `).join('')}
          </div>
        </div>
        <div class="table-wrap">
          <table class="matrix-table">
            <thead>
              <tr>
                <th>Agent</th>
                ${players.map((p) => `<th>${esc(p.name)}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${players.map((row) => `
                <tr>
                  <th style="text-align:left">${esc(row.name)}</th>
                  ${players.map((col) => {
                    const c = cellFor(row.id, col.id);
                    return `<td><div class="matrix-cell" style="background:${c.bg};padding:6px 4px">${c.text}</div></td>`;
                  }).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <h3 class="card-title">Minimum Games Filter</h3>
          <div class="pill-group">
            ${[1, 2, 3].map((n) => `
              <button class="pill ${this.ui.minGames === n ? 'active' : ''}" data-mingames="${n}">${n}+ Games</button>
            `).join('')}
          </div>
        </div>

        <div class="grid grid-2">
          <div>
            <h4 style="margin:0 0 10px">Exact Team Compositions (Spymaster + Operatives)</h4>
            <div class="table-wrap">
              <table>
                <thead><tr><th>Spymaster</th><th>Operatives</th><th>Record</th><th>Win %</th></tr></thead>
                <tbody>
                  ${comps.length ? comps.map((c) => `
                    <tr>
                      <td><strong>${esc(nameOf(c.spyId))}</strong></td>
                      <td>${c.opIds.map((id) => esc(nameOf(id))).join(', ')}</td>
                      <td class="mono">${c.wins}-${c.games - c.wins}</td>
                      <td class="mono"><strong>${pct(c.winPct)}</strong></td>
                    </tr>
                  `).join('') : '<tr><td colspan="4" class="empty-state">No compositions match filter.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h4 style="margin:0 0 10px">Spymaster → Operative Synergy Lift</h4>
            <div class="table-wrap">
              <table>
                <thead><tr><th>Spy → Op</th><th>Record</th><th>Win %</th><th>Synergy Lift</th></tr></thead>
                <tbody>
                  ${pairs.length ? pairs.map((p) => `
                    <tr>
                      <td><strong>${esc(nameOf(p.spyId))}</strong> → ${esc(nameOf(p.opId))}</td>
                      <td class="mono">${p.wins}-${p.games - p.wins}</td>
                      <td class="mono">${pct(p.winPct)}</td>
                      <td class="mono ${p.synergyLift >= 0 ? 'pos' : 'neg'}">
                        ${p.synergyLift >= 0 ? '+' : ''}${Math.round(p.synergyLift * 100)}%
                      </td>
                    </tr>
                  `).join('') : '<tr><td colspan="4" class="empty-state">No pairs match filter.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-mmode]').forEach((b) =>
      b.addEventListener('click', () => {
        this.ui.matrixMode = b.dataset.mmode;
        this.renderMatrix();
      })
    );
    container.querySelectorAll('[data-mingames]').forEach((b) =>
      b.addEventListener('click', () => {
        this.ui.minGames = Number(b.dataset.mingames);
        this.renderMatrix();
      })
    );
  }

  /* ===================== TAB 3: PREDICTOR & BALANCER ===================== */
  renderPredictor() {
    const a = this.analysis;
    const m = this.model;
    const L = this.ui.predLineup;
    const nameOf = (id) => a.statsById[id]?.name || id;

    const assigned = new Set([L.redSpy, ...L.redOps, L.blueSpy, ...L.blueOps].filter(Boolean));
    const ready = L.redSpy && L.blueSpy && L.redOps.length > 0 && L.blueOps.length > 0;
    const pred = ready ? MLPredictor.predict(m, a, L) : null;

    const balancerRes = AutoBalancer.generateMatchups(
      Array.from(this.ui.balancerAttendees).filter((id) => a.statsById[id]),
      m,
      a,
      {
        avoidRepeatSpymasters: this.ui.avoidRepeatSpy,
        avoidRepeatTeammates: this.ui.avoidRepeatTeam,
      }
    );

    const container = document.getElementById('tab-predictor');
    container.innerHTML = `
      <div class="grid grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Live Team Composition Predictor</h3>
              <p class="card-sub">Click a slot below, then click agents to assign teams.</p>
            </div>
            <div class="pill-group">
              <button class="pill ${L.startingTeam === 'red' ? 'active' : ''}" data-pstart="red">Red Starts (9)</button>
              <button class="pill ${L.startingTeam === 'blue' ? 'active' : ''}" data-pstart="blue">Blue Starts (9)</button>
            </div>
          </div>

          <div class="grid grid-2" style="gap:10px">
            <div class="team-box red">
              <strong style="color:#fca5a5">RED TEAM</strong>
              <div class="slot ${this.ui.predSlot === 'redSpy' ? 'active-slot' : ''}" data-pslot="redSpy">
                <div class="slot-label">Spymaster (1)</div>
                ${L.redSpy ? `<span class="chip" data-premove="redSpy:${esc(L.redSpy)}">${esc(nameOf(L.redSpy))} ×</span>` : '<span class="kpi-meta">Click to select</span>'}
              </div>
              <div class="slot ${this.ui.predSlot === 'redOps' ? 'active-slot' : ''}" data-pslot="redOps">
                <div class="slot-label">Operatives (1+)</div>
                ${L.redOps.length ? L.redOps.map((id) => `<span class="chip" data-premove="redOps:${esc(id)}">${esc(nameOf(id))} ×</span>`).join('') : '<span class="kpi-meta">Click to add</span>'}
              </div>
            </div>

            <div class="team-box blue">
              <strong style="color:#93c5fd">BLUE TEAM</strong>
              <div class="slot ${this.ui.predSlot === 'blueSpy' ? 'active-slot' : ''}" data-pslot="blueSpy">
                <div class="slot-label">Spymaster (1)</div>
                ${L.blueSpy ? `<span class="chip" data-premove="blueSpy:${esc(L.blueSpy)}">${esc(nameOf(L.blueSpy))} ×</span>` : '<span class="kpi-meta">Click to select</span>'}
              </div>
              <div class="slot ${this.ui.predSlot === 'blueOps' ? 'active-slot' : ''}" data-pslot="blueOps">
                <div class="slot-label">Operatives (1+)</div>
                ${L.blueOps.length ? L.blueOps.map((id) => `<span class="chip" data-premove="blueOps:${esc(id)}">${esc(nameOf(id))} ×</span>`).join('') : '<span class="kpi-meta">Click to add</span>'}
              </div>
            </div>
          </div>

          <div style="margin-top:12px">
            <div class="slot-label">Available Roster (Click to assign to highlighted slot)</div>
            ${this.state.players.map((p) => `
              <button class="chip ${assigned.has(p.id) ? 'assigned' : ''}" data-padd="${esc(p.id)}">${esc(p.name)}</button>
            `).join('')}
          </div>

          ${pred ? `
            <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border)">
              <div class="prob-hero">
                <span class="prob-red">RED ${Math.round(pred.redProb * 100)}%</span>
                <span class="prob-blue">BLUE ${Math.round(pred.blueProb * 100)}%</span>
              </div>
              <div class="split-bar" style="height:14px">
                <div class="split-red" style="width:${(pred.redProb * 100).toFixed(1)}%"></div>
                <div class="split-blue" style="width:${(pred.blueProb * 100).toFixed(1)}%"></div>
              </div>
              <div class="kpi-meta" style="display:flex;justify-content:space-between;margin-top:6px">
                <span>95% Bootstrap CI (Red): ${Math.round(pred.ciLow * 100)}% – ${Math.round(pred.ciHigh * 100)}%</span>
                <button id="fairest-swap-btn" class="btn btn-sm">Suggest Fairest Swap</button>
              </div>
              <div style="margin-top:12px">
                ${pred.contributions.map((c) => {
                  const mag = Math.min(50, Math.abs(c.logOdds) * 35);
                  const isRed = c.logOdds >= 0;
                  return `
                    <div class="factor-row">
                      <span>${esc(c.label)}</span>
                      <div class="factor-track">
                        <div class="factor-fill" style="
                          left:${isRed ? 50 - mag : 50}%;
                          width:${mag}%;
                          background:${isRed ? 'var(--red)' : 'var(--blue)'};
                        "></div>
                      </div>
                      <span class="mono" style="text-align:right;color:${isRed ? '#f87171' : '#60a5fa'}">
                        ${isRed ? '+' : ''}${c.logOdds.toFixed(2)}
                      </span>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          ` : '<div class="empty-state">Assign at least 1 Spymaster and 1 Operative per team.</div>'}
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Model Diagnostics &amp; Learned Weights</h3>
              <p class="card-sub">L2-Regularized Logistic Regression · ${m.sampleSize} training matches</p>
            </div>
            <span class="badge badge-gold">${m.status}</span>
          </div>
          <div class="grid grid-3" style="margin-bottom:14px">
            <div class="card" style="padding:10px">
              <div class="kpi-label">Walk-Forward Acc</div>
              <div class="kpi-value" style="font-size:1.2rem">${m.accuracy !== null ? pct(m.accuracy) : '—'}</div>
            </div>
            <div class="card" style="padding:10px">
              <div class="kpi-label">Brier Score</div>
              <div class="kpi-value" style="font-size:1.2rem">${m.brier !== null ? m.brier.toFixed(3) : '—'}</div>
            </div>
            <div class="card" style="padding:10px">
              <div class="kpi-label">Log-Loss</div>
              <div class="kpi-value" style="font-size:1.2rem">${m.logLoss !== null ? m.logLoss.toFixed(3) : '—'}</div>
            </div>
          </div>
          <div class="chart-box" style="height:240px"><canvas id="chart-weights"></canvas></div>
        </div>
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h3 class="card-title">Game Night Auto-Balancer</h3>
            <p class="card-sub">Select who is playing tonight (4–10 players) to generate the fairest team splits.</p>
          </div>
          <div class="pill-group">
            <button class="pill ${this.ui.avoidRepeatSpy ? 'active' : ''}" id="toggle-repeat-spy">Avoid Repeat Spymasters</button>
            <button class="pill ${this.ui.avoidRepeatTeam ? 'active' : ''}" id="toggle-repeat-team">Mix Last Teams</button>
          </div>
        </div>
        <div class="pill-group" style="margin-bottom:14px">
          ${this.state.players.map((p) => `
            <button class="pill ${this.ui.balancerAttendees.has(p.id) ? 'active' : ''}" data-attendee="${esc(p.id)}">
              ${esc(p.name)}
            </button>
          `).join('')}
        </div>

        <div class="grid grid-2">
          ${balancerRes.fairest.map((opt, idx) => `
            <div class="card" style="background:var(--bg)">
              <div class="card-header" style="margin-bottom:8px">
                <span class="badge badge-green">Fairest #${idx + 1}</span>
                <span class="mono">Red ${Math.round(opt.pred.redProb * 100)}% vs Blue ${Math.round(opt.pred.blueProb * 100)}%</span>
              </div>
              <div style="font-size:0.86rem;line-height:1.6">
                <div><span class="badge badge-red">RED</span> <strong>${esc(nameOf(opt.lineup.redSpy))}</strong> (Spy) + ${opt.lineup.redOps.map((id) => esc(nameOf(id))).join(', ')}</div>
                <div><span class="badge badge-blue">BLUE</span> <strong>${esc(nameOf(opt.lineup.blueSpy))}</strong> (Spy) + ${opt.lineup.blueOps.map((id) => esc(nameOf(id))).join(', ')}</div>
              </div>
              <div style="margin-top:10px;display:flex;gap:8px">
                <button class="btn btn-sm" data-loadpred="${idx}">Inspect in Predictor</button>
                <button class="btn btn-sm btn-primary" data-loadlog="${idx}">Send to Match Logger</button>
              </div>
            </div>
          `).join('')}
          ${balancerRes.rivalry ? `
            <div class="card" style="background:var(--bg);border-color:rgba(168,85,247,0.5)">
              <div class="card-header" style="margin-bottom:8px">
                <span class="badge" style="border-color:var(--purple);color:#d8b4fe">High-Variance Rivalry</span>
                <span class="mono">Red ${Math.round(balancerRes.rivalry.pred.redProb * 100)}% vs Blue ${Math.round(balancerRes.rivalry.pred.blueProb * 100)}%</span>
              </div>
              <div style="font-size:0.86rem;line-height:1.6">
                <div><span class="badge badge-red">RED</span> <strong>${esc(nameOf(balancerRes.rivalry.lineup.redSpy))}</strong> (Spy) + ${balancerRes.rivalry.lineup.redOps.map((id) => esc(nameOf(id))).join(', ')}</div>
                <div><span class="badge badge-blue">BLUE</span> <strong>${esc(nameOf(balancerRes.rivalry.lineup.blueSpy))}</strong> (Spy) + ${balancerRes.rivalry.lineup.blueOps.map((id) => esc(nameOf(id))).join(', ')}</div>
              </div>
            </div>
          ` : ''}
        </div>
      </div>
    `;

    container.querySelectorAll('[data-pstart]').forEach((b) =>
      b.addEventListener('click', () => {
        this.ui.predLineup.startingTeam = b.dataset.pstart;
        this.renderPredictor();
      })
    );
    container.querySelectorAll('[data-pslot]').forEach((el) =>
      el.addEventListener('click', () => {
        this.ui.predSlot = el.dataset.pslot;
        this.renderPredictor();
      })
    );
    container.querySelectorAll('[data-premove]').forEach((el) =>
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const [slot, id] = el.dataset.premove.split(':');
        if (slot === 'redSpy' || slot === 'blueSpy') this.ui.predLineup[slot] = null;
        else this.ui.predLineup[slot] = this.ui.predLineup[slot].filter((x) => x !== id);
        this.renderPredictor();
      })
    );
    container.querySelectorAll('[data-padd]').forEach((el) =>
      el.addEventListener('click', () => {
        this._assignToLineup(this.ui.predLineup, this.ui.predSlot, el.dataset.padd);
        this.renderPredictor();
      })
    );

    const swapBtn = document.getElementById('fairest-swap-btn');
    if (swapBtn && ready) {
      swapBtn.addEventListener('click', () => {
        const res = MLPredictor.suggestFairestSwap(m, a, L);
        this.ui.predLineup = res.lineup;
        this.toast(res.description);
        this.renderPredictor();
      });
    }

    container.querySelectorAll('[data-attendee]').forEach((b) =>
      b.addEventListener('click', () => {
        const id = b.dataset.attendee;
        if (this.ui.balancerAttendees.has(id)) this.ui.balancerAttendees.delete(id);
        else this.ui.balancerAttendees.add(id);
        this.renderPredictor();
      })
    );

    document.getElementById('toggle-repeat-spy')?.addEventListener('click', () => {
      this.ui.avoidRepeatSpy = !this.ui.avoidRepeatSpy;
      this.renderPredictor();
    });
    document.getElementById('toggle-repeat-team')?.addEventListener('click', () => {
      this.ui.avoidRepeatTeam = !this.ui.avoidRepeatTeam;
      this.renderPredictor();
    });

    container.querySelectorAll('[data-loadpred]').forEach((b) =>
      b.addEventListener('click', () => {
        this.ui.predLineup = { ...balancerRes.fairest[Number(b.dataset.loadpred)].lineup };
        this.renderPredictor();
      })
    );
    container.querySelectorAll('[data-loadlog]').forEach((b) =>
      b.addEventListener('click', () => {
        const chosen = balancerRes.fairest[Number(b.dataset.loadlog)].lineup;
        const send = () => {
          this.ui.editingMatchId = null;
          this.ui.loggerDraft = { ...this._blankDraft(), ...chosen };
          this.switchTab('logger');
        };
        if (this.authState.canEdit) send();
        else this.openPasscodeModal(send);
      })
    );

    this.charts.renderFeatureWeights('chart-weights', m, MLPredictor.FEATURE_NAMES);
  }

  /* ===================== TAB 4: HISTORY & RECAPS ===================== */
  renderHistory() {
    const a = this.analysis;
    const canEdit = this.authState.canEdit;
    const nameOf = (id) => a.statsById[id]?.name || id;
    const weeks = a.sessions.map((s) => s.week);

    const filteredSessions = a.sessions
      .filter((s) => this.ui.historyWeek === 'all' || String(s.week) === String(this.ui.historyWeek))
      .map((s) => ({
        ...s,
        matches: s.matches.filter((m) => {
          if (this.ui.historyWinType !== 'all' && m.winType !== this.ui.historyWinType) return false;
          if (this.ui.historyPlayer !== 'all') {
            const all = [m.redSpymaster, ...m.redOperatives, m.blueSpymaster, ...m.blueOperatives];
            if (!all.includes(this.ui.historyPlayer)) return false;
          }
          return true;
        }),
      }))
      .filter((s) => s.matches.length > 0);

    const container = document.getElementById('tab-history');
    container.innerHTML = `
      <div class="card">
        <div class="form-row" style="margin-top:0">
          <div class="field">
            <label>Filter by Week</label>
            <select id="hist-week">
              <option value="all">All Weeks</option>
              ${weeks.map((w) => `<option value="${w}" ${String(this.ui.historyWeek) === String(w) ? 'selected' : ''}>Week ${w}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Filter by Agent</label>
            <select id="hist-player">
              <option value="all">All Agents</option>
              ${this.state.players.map((p) => `<option value="${esc(p.id)}" ${this.ui.historyPlayer === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Win Condition</label>
            <select id="hist-wintype">
              <option value="all" ${this.ui.historyWinType === 'all' ? 'selected' : ''}>All Finishes</option>
              <option value="normal" ${this.ui.historyWinType === 'normal' ? 'selected' : ''}>Normal Words</option>
              <option value="assassin" ${this.ui.historyWinType === 'assassin' ? 'selected' : ''}>Assassin Only</option>
            </select>
          </div>
        </div>
      </div>

      ${filteredSessions.length ? filteredSessions.map((s) => `
        <div class="card section-gap">
          <div class="card-header">
            <div>
              <h3 class="card-title">Week ${s.week} · ${esc(s.date)}</h3>
              <p class="card-sub">${s.games} games · Red ${s.redWins} – Blue ${s.blueWins}</p>
            </div>
            ${s.mvpId ? `<span class="badge badge-gold">Session MVP: ${esc(nameOf(s.mvpId))} (${s.mvpDelta >= 0 ? '+' : ''}${s.mvpDelta} Elo)</span>` : ''}
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Red Team</th>
                  <th>Blue Team</th>
                  <th>Result</th>
                  <th>Elo Swing</th>
                  <th>Notes</th>
                  ${canEdit ? '<th>Actions</th>' : ''}
                </tr>
              </thead>
              <tbody>
                ${s.matches.map((m) => `
                  <tr>
                    <td class="mono">G${m.matchIndex}</td>
                    <td><strong>${esc(nameOf(m.redSpymaster))}</strong> + ${m.redOperatives.map((id) => esc(nameOf(id))).join(', ')}</td>
                    <td><strong>${esc(nameOf(m.blueSpymaster))}</strong> + ${m.blueOperatives.map((id) => esc(nameOf(id))).join(', ')}</td>
                    <td>
                      <span class="badge ${m.winner === 'red' ? 'badge-red' : 'badge-blue'}">${m.winner.toUpperCase()}</span>
                      ${m.winType === 'assassin' ? '<span class="badge badge-gold">ASSASSIN</span>' : `<span class="kpi-meta">${m.cardsRemaining} left</span>`}
                    </td>
                    <td class="mono">±${m.eloSwing}</td>
                    <td style="white-space:normal;max-width:220px;color:var(--muted)">${esc(m.notes || '')}</td>
                    ${canEdit ? `
                      <td>
                        <button class="btn btn-sm" data-editmatch="${esc(m.id)}">Edit</button>
                        <button class="btn btn-sm btn-red" data-delmatch="${esc(m.id)}">Delete</button>
                      </td>
                    ` : ''}
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `).join('') : '<div class="card section-gap empty-state">No matches match the current filters.</div>'}
    `;

    document.getElementById('hist-week').addEventListener('change', (e) => {
      this.ui.historyWeek = e.target.value;
      this.renderHistory();
    });
    document.getElementById('hist-player').addEventListener('change', (e) => {
      this.ui.historyPlayer = e.target.value;
      this.renderHistory();
    });
    document.getElementById('hist-wintype').addEventListener('change', (e) => {
      this.ui.historyWinType = e.target.value;
      this.renderHistory();
    });

    container.querySelectorAll('[data-editmatch]').forEach((b) =>
      b.addEventListener('click', () => {
        const match = this.state.matches.find((x) => x.id === b.dataset.editmatch);
        if (!match) return;
        this.ui.editingMatchId = match.id;
        this.ui.loggerDraft = {
          week: match.week,
          date: match.date,
          startingTeam: match.startingTeam,
          winner: match.winner,
          winType: match.winType,
          cardsRemaining: match.cardsRemaining,
          redSpy: match.redSpymaster,
          redOps: [...match.redOperatives],
          blueSpy: match.blueSpymaster,
          blueOps: [...match.blueOperatives],
          notes: match.notes || '',
        };
        this.switchTab('logger');
      })
    );

    container.querySelectorAll('[data-delmatch]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm('Delete this match permanently?')) return;
        try {
          await this.store.deleteMatch(b.dataset.delmatch);
          this.toast('Match deleted.');
        } catch (err) {
          this.toast(err.message);
        }
      })
    );
  }

  /* ===================== TAB 5: LOG MATCH & DATA ===================== */
  renderLogger() {
    const d = this.ui.loggerDraft;
    const canEdit = this.authState.canEdit;
    const nameOf = (id) => this.analysis.statsById[id]?.name || id;
    const assigned = new Set([d.redSpy, ...d.redOps, d.blueSpy, ...d.blueOps].filter(Boolean));
    const dimClass = canEdit ? '' : 'readonly-dim';

    const container = document.getElementById('tab-logger');
    container.innerHTML = `
      ${!canEdit ? `
        <div class="lock-banner">
          <div>
            <strong>View-Only Mode</strong>
            <div class="card-sub">Unlock with your group passcode to log matches, manage the roster, or import data.</div>
          </div>
          <button id="banner-unlock-btn" class="btn btn-primary">Unlock Editing</button>
        </div>
      ` : ''}

      <div class="grid grid-2">
        <div class="card ${dimClass}">
          <div class="card-header">
            <div>
              <h3 class="card-title">${this.ui.editingMatchId ? 'Edit Logged Match' : 'Click-to-Assign Match Logger'}</h3>
              <p class="card-sub">Select a slot, click agents to assign, then save to sync instantly.</p>
            </div>
            ${this.ui.editingMatchId ? '<button id="cancel-edit-btn" class="btn btn-sm">Cancel Edit</button>' : ''}
          </div>

          <div class="grid grid-2" style="gap:10px">
            <div class="team-box red">
              <strong style="color:#fca5a5">RED TEAM</strong>
              <div class="slot ${this.ui.loggerSlot === 'redSpy' ? 'active-slot' : ''}" data-lslot="redSpy">
                <div class="slot-label">Spymaster (1)</div>
                ${d.redSpy ? `<span class="chip" data-lremove="redSpy:${esc(d.redSpy)}">${esc(nameOf(d.redSpy))} ×</span>` : '<span class="kpi-meta">Click slot then agent</span>'}
              </div>
              <div class="slot ${this.ui.loggerSlot === 'redOps' ? 'active-slot' : ''}" data-lslot="redOps">
                <div class="slot-label">Operatives (1+)</div>
                ${d.redOps.length ? d.redOps.map((id) => `<span class="chip" data-lremove="redOps:${esc(id)}">${esc(nameOf(id))} ×</span>`).join('') : '<span class="kpi-meta">Click slot then agents</span>'}
              </div>
            </div>

            <div class="team-box blue">
              <strong style="color:#93c5fd">BLUE TEAM</strong>
              <div class="slot ${this.ui.loggerSlot === 'blueSpy' ? 'active-slot' : ''}" data-lslot="blueSpy">
                <div class="slot-label">Spymaster (1)</div>
                ${d.blueSpy ? `<span class="chip" data-lremove="blueSpy:${esc(d.blueSpy)}">${esc(nameOf(d.blueSpy))} ×</span>` : '<span class="kpi-meta">Click slot then agent</span>'}
              </div>
              <div class="slot ${this.ui.loggerSlot === 'blueOps' ? 'active-slot' : ''}" data-lslot="blueOps">
                <div class="slot-label">Operatives (1+)</div>
                ${d.blueOps.length ? d.blueOps.map((id) => `<span class="chip" data-lremove="blueOps:${esc(id)}">${esc(nameOf(id))} ×</span>`).join('') : '<span class="kpi-meta">Click slot then agents</span>'}
              </div>
            </div>
          </div>

          <div style="margin-top:12px">
            <div class="slot-label">Roster</div>
            ${this.state.players.map((p) => `
              <button class="chip ${assigned.has(p.id) ? 'assigned' : ''}" data-ladd="${esc(p.id)}">${esc(p.name)}</button>
            `).join('')}
          </div>

          <div class="form-row">
            <div class="field">
              <label>Winner</label>
              <select id="log-winner">
                <option value="red" ${d.winner === 'red' ? 'selected' : ''}>Red Team</option>
                <option value="blue" ${d.winner === 'blue' ? 'selected' : ''}>Blue Team</option>
              </select>
            </div>
            <div class="field">
              <label>Starting Team (9 Words)</label>
              <select id="log-start">
                <option value="red" ${d.startingTeam === 'red' ? 'selected' : ''}>Red Started</option>
                <option value="blue" ${d.startingTeam === 'blue' ? 'selected' : ''}>Blue Started</option>
              </select>
            </div>
            <div class="field">
              <label>Win Type</label>
              <select id="log-wintype">
                <option value="normal" ${d.winType === 'normal' ? 'selected' : ''}>Normal</option>
                <option value="assassin" ${d.winType === 'assassin' ? 'selected' : ''}>Assassin</option>
              </select>
            </div>
          </div>

          <div class="form-row">
            <div class="field">
              <label>Loser Cards Remaining (0–9)</label>
              <input id="log-cards" type="number" min="0" max="9" value="${d.cardsRemaining}" />
            </div>
            <div class="field">
              <label>Week #</label>
              <input id="log-week" type="number" min="1" value="${d.week}" />
            </div>
            <div class="field">
              <label>Date</label>
              <input id="log-date" type="date" value="${esc(d.date)}" />
            </div>
          </div>

          <div class="form-row">
            <div class="field">
              <label>Match Notes (Optional)</label>
              <input id="log-notes" type="text" placeholder="Clutch 4-word clue..." value="${esc(d.notes)}" />
            </div>
          </div>

          <div style="margin-top:14px;display:flex;gap:10px">
            <button id="save-match-btn" class="btn btn-primary">${this.ui.editingMatchId ? 'Update Match' : 'Save & Sync Match'}</button>
            <button id="reset-draft-btn" class="btn">Clear Form</button>
          </div>
        </div>

        <div class="grid" style="align-content:start">
          <div class="card ${dimClass}">
            <div class="card-header">
              <h3 class="card-title">Roster Management</h3>
            </div>
            <div class="form-row" style="margin-top:0">
              <div class="field">
                <input id="new-player-name" type="text" placeholder="Add new friend..." />
              </div>
              <button id="add-player-btn" class="btn btn-primary">Add Agent</button>
            </div>
            <div class="table-wrap" style="margin-top:12px">
              <table>
                <tbody>
                  ${this.state.players.map((p) => `
                    <tr>
                      <td><strong>${esc(p.name)}</strong></td>
                      <td style="text-align:right">
                        <button class="btn btn-sm" data-rename="${esc(p.id)}">Rename</button>
                        <button class="btn btn-sm btn-red" data-delplayer="${esc(p.id)}">Remove</button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <h3 class="card-title">Database &amp; Backups</h3>
            </div>
            <div class="pill-group">
              <button id="export-json-btn" class="btn">Export JSON</button>
              <button id="export-csv-btn" class="btn">Export CSV</button>
              ${canEdit ? `
                <label class="btn" style="cursor:pointer">
                  Import JSON
                  <input id="import-json-input" type="file" accept=".json" style="display:none" />
                </label>
                <button id="seed-data-btn" class="btn">Load Sample Season</button>
                <button id="clear-data-btn" class="btn btn-red">Clear All Data</button>
              ` : ''}
            </div>
          </div>
        </div>
      </div>
    `;

    document.getElementById('banner-unlock-btn')?.addEventListener('click', () => {
      this.openPasscodeModal();
    });

    document.getElementById('export-json-btn').addEventListener('click', () => {
      this._downloadFile('codenames-backup.json', this.store.exportJson(), 'application/json');
    });
    document.getElementById('export-csv-btn').addEventListener('click', () => {
      this._downloadFile('codenames-matches.csv', this.store.exportCsv(), 'text/csv');
    });

    if (!canEdit) return;

    container.querySelectorAll('[data-lslot]').forEach((el) =>
      el.addEventListener('click', () => {
        this.ui.loggerSlot = el.dataset.lslot;
        this.renderLogger();
      })
    );
    container.querySelectorAll('[data-lremove]').forEach((el) =>
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const [slot, id] = el.dataset.lremove.split(':');
        if (slot === 'redSpy' || slot === 'blueSpy') d[slot] = null;
        else d[slot] = d[slot].filter((x) => x !== id);
        this.renderLogger();
      })
    );
    container.querySelectorAll('[data-ladd]').forEach((el) =>
      el.addEventListener('click', () => {
        this._assignToLineup(d, this.ui.loggerSlot, el.dataset.ladd);
        this.renderLogger();
      })
    );

    const syncDraftInputs = () => {
      d.winner = document.getElementById('log-winner').value;
      d.startingTeam = document.getElementById('log-start').value;
      d.winType = document.getElementById('log-wintype').value;
      d.cardsRemaining = Number(document.getElementById('log-cards').value) || 0;
      d.week = Number(document.getElementById('log-week').value) || 1;
      d.date = document.getElementById('log-date').value;
      d.notes = document.getElementById('log-notes').value;
    };

    document.getElementById('save-match-btn').addEventListener('click', async () => {
      syncDraftInputs();
      if (!d.redSpy || !d.blueSpy || !d.redOps.length || !d.blueOps.length) {
        this.toast('Assign 1 Spymaster and at least 1 Operative per team.');
        return;
      }
      const payload = {
        week: d.week,
        date: d.date,
        startingTeam: d.startingTeam,
        winner: d.winner,
        winType: d.winType,
        cardsRemaining: d.cardsRemaining,
        redSpymaster: d.redSpy,
        redOperatives: d.redOps,
        blueSpymaster: d.blueSpy,
        blueOperatives: d.blueOps,
        notes: d.notes.trim(),
      };
      try {
        if (this.ui.editingMatchId) {
          await this.store.updateMatch(this.ui.editingMatchId, payload);
          this.ui.editingMatchId = null;
          this.toast('Match updated and synced!');
        } else {
          await this.store.addMatch(payload);
          this.toast('Match logged and synced!');
        }
        this.ui.loggerDraft = this._blankDraft();
        this.switchTab('overview');
      } catch (err) {
        this.toast(err.message);
      }
    });

    document.getElementById('reset-draft-btn').addEventListener('click', () => {
      this.ui.editingMatchId = null;
      this.ui.loggerDraft = this._blankDraft();
      this.renderLogger();
    });

    document.getElementById('cancel-edit-btn')?.addEventListener('click', () => {
      this.ui.editingMatchId = null;
      this.ui.loggerDraft = this._blankDraft();
      this.renderLogger();
    });

    document.getElementById('add-player-btn').addEventListener('click', async () => {
      const inp = document.getElementById('new-player-name');
      try {
        await this.store.addPlayer(inp.value);
        inp.value = '';
        this.toast('Agent added to roster.');
      } catch (err) {
        this.toast(err.message);
      }
    });

    container.querySelectorAll('[data-rename]').forEach((b) =>
      b.addEventListener('click', async () => {
        const p = this.state.players.find((x) => x.id === b.dataset.rename);
        const next = prompt('New agent name:', p?.name || '');
        if (!next) return;
        try {
          await this.store.renamePlayer(p.id, next);
          this.toast('Agent renamed.');
        } catch (err) {
          this.toast(err.message);
        }
      })
    );

    container.querySelectorAll('[data-delplayer]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          await this.store.deletePlayer(b.dataset.delplayer);
          this.toast('Agent removed.');
        } catch (err) {
          this.toast(err.message);
        }
      })
    );

    document.getElementById('import-json-input').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        await this.store.importJson(await file.text());
        this.toast('JSON imported and synced!');
      } catch (err) {
        this.toast(`Import failed: ${err.message}`);
      }
    });

    document.getElementById('seed-data-btn').addEventListener('click', async () => {
      if (!confirm('Replace current data with the sample season?')) return;
      try {
        await this.store.seedSampleData();
        this.toast('Sample season loaded.');
      } catch (err) {
        this.toast(err.message);
      }
    });

    document.getElementById('clear-data-btn').addEventListener('click', async () => {
      if (!confirm('Erase all players and matches from the database?')) return;
      try {
        await this.store.clearAllData();
        this.toast('All data cleared.');
      } catch (err) {
        this.toast(err.message);
      }
    });
  }

  _assignToLineup(lineup, slot, playerId) {
    if (lineup.redSpy === playerId) lineup.redSpy = null;
    if (lineup.blueSpy === playerId) lineup.blueSpy = null;
    lineup.redOps = lineup.redOps.filter((x) => x !== playerId);
    lineup.blueOps = lineup.blueOps.filter((x) => x !== playerId);

    if (slot === 'redSpy' || slot === 'blueSpy') lineup[slot] = playerId;
    else lineup[slot].push(playerId);
  }

  openDossier(playerId) {
    const d = EloEngine.buildDossier(playerId, this.analysis);
    if (!d) return;
    const p = d.player;
    const nameOf = (id) => this.analysis.statsById[id]?.name || id;

    document.getElementById('dossier-archetype').textContent = p.archetype;
    document.getElementById('dossier-name').textContent = p.name;
    document.getElementById('dossier-body').innerHTML = `
      <div class="grid grid-3">
        <div class="card" style="background:var(--bg);padding:12px">
          <div class="kpi-label">Overall Elo</div>
          <div class="kpi-value" style="font-size:1.3rem">${p.overallElo}</div>
          <div class="kpi-meta">Peak: ${p.peakOverallElo} · ${p.wins}-${p.losses}</div>
        </div>
        <div class="card" style="background:var(--bg);padding:12px">
          <div class="kpi-label">Spymaster Elo</div>
          <div class="kpi-value" style="font-size:1.3rem">${p.spyElo}</div>
          <div class="kpi-meta">${p.spyWins}-${p.spyGames - p.spyWins} (${pct(p.spyWinPct)})</div>
        </div>
        <div class="card" style="background:var(--bg);padding:12px">
          <div class="kpi-label">Operative Elo</div>
          <div class="kpi-value" style="font-size:1.3rem">${p.opElo}</div>
          <div class="kpi-meta">${p.opWins}-${p.opGames - p.opWins} (${pct(p.opWinPct)})</div>
        </div>
      </div>

      <div class="grid grid-2 section-gap">
        <div class="card" style="background:var(--bg);padding:12px">
          <div class="kpi-label">Relationships (Min 2 Games)</div>
          <div style="margin-top:8px;font-size:0.86rem;line-height:1.7">
            <div>Best Partner: <strong>${d.bestPartner ? `${esc(nameOf(d.bestPartner.id))} (${pct(d.bestPartner.winPct)})` : '—'}</strong></div>
            <div>Toughest Partner: <strong>${d.toughestPartner ? `${esc(nameOf(d.toughestPartner.id))} (${pct(d.toughestPartner.winPct)})` : '—'}</strong></div>
            <div>Favorite Victim: <strong>${d.favoriteVictim ? `${esc(nameOf(d.favoriteVictim.id))} (${pct(d.favoriteVictim.winPct)})` : '—'}</strong></div>
            <div>Nemesis: <strong>${d.nemesis ? `${esc(nameOf(d.nemesis.id))} (${pct(d.nemesis.winPct)})` : '—'}</strong></div>
          </div>
        </div>
        <div class="card" style="background:var(--bg);padding:12px">
          <div class="kpi-label">Assassin Telemetry</div>
          <div style="margin-top:8px;font-size:0.86rem;line-height:1.7">
            <div>Wins by Opponent Assassin: <strong>${p.assassinWins}</strong></div>
            <div>Losses to Assassin: <strong>${p.assassinLosses}</strong></div>
            <div>As Spymaster: <strong>${p.assassinLossesAsSpy}</strong> · As Operative: <strong>${p.assassinLossesAsOp}</strong></div>
          </div>
        </div>
      </div>

      <div class="chart-box section-gap" style="height:230px">
        <canvas id="chart-dossier"></canvas>
      </div>
    `;

    document.getElementById('dossier-modal').classList.remove('hidden');
    this.charts.renderDossierElo('chart-dossier', p);
  }

  _downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }
}