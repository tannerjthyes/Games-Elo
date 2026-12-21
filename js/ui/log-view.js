import { esc, downloadFile, showToast, openConfirm } from './dom-utils.js';

export function renderLogTab(ctx) {
  const { authState, ui, state, engineData } = ctx;
  const canEdit = authState.canEdit;

  document.getElementById('log-lock-banner').classList.toggle('hidden', canEdit);
  document.getElementById('logger-form-card').classList.toggle('readonly-dim', !canEdit);
  document.getElementById('roster-card').classList.toggle('readonly-dim', !canEdit);
  document.getElementById('wrap-import-json').classList.toggle('hidden', !canEdit);
  document.getElementById('btn-load-sample').classList.toggle('hidden', !canEdit);
  document.getElementById('btn-clear-all').classList.toggle('hidden', !canEdit);

  ['redSpy', 'redOps', 'blueSpy', 'blueOps'].forEach((s) => {
    const btn = document.getElementById(`slot-btn-${s}`);
    btn.className =
      ui.activeSlot === s
        ? 'slot-btn p-2.5 rounded-xl border text-left transition bg-surfaceElev border-goldIntel ring-1 ring-goldIntel'
        : 'slot-btn p-2.5 rounded-xl border text-left transition bg-surface border-slate-800 hover:border-slate-600';
  });

  const dn = (n) => ctx.displayName(n);

  document.getElementById('slot-val-redSpy').textContent = ui.logRedSpy ? dn(ui.logRedSpy) : '—';
  document.getElementById('slot-val-redOps').textContent = ui.logRedOps.size ? Array.from(ui.logRedOps).map(dn).join(', ') : '—';
  document.getElementById('slot-val-blueSpy').textContent = ui.logBlueSpy ? dn(ui.logBlueSpy) : '—';
  document.getElementById('slot-val-blueOps').textContent = ui.logBlueOps.size ? Array.from(ui.logBlueOps).map(dn).join(', ') : '—';

  const pool = document.getElementById('logger-player-pool');
  pool.innerHTML = state.players
    .map((p) => {
      let tag = '';
      let cls = 'bg-surface border-slate-700 text-slate-200 hover:border-goldIntel';
      if (p === ui.logRedSpy) { tag = ' (R-Spy)'; cls = 'bg-redAgent text-white border-redAgent'; }
      else if (ui.logRedOps.has(p)) { tag = ' (R-Op)'; cls = 'bg-redAgent/30 text-red-200 border-redAgent/60'; }
      else if (p === ui.logBlueSpy) { tag = ' (B-Spy)'; cls = 'bg-blueAgent text-white border-blueAgent'; }
      else if (ui.logBlueOps.has(p)) { tag = ' (B-Op)'; cls = 'bg-blueAgent/30 text-blue-200 border-blueAgent/60'; }
      return `<button type="button" data-poolplayer="${esc(p)}" class="px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${cls}">${esc(dn(p))}${tag}</button>`;
    })
    .join('');

  pool.querySelectorAll('[data-poolplayer]').forEach((btn) => {
    btn.addEventListener('click', () => assignPlayerToActiveSlot(ctx, btn.dataset.poolplayer));
  });

  const styleToggle = (id, active, colorCls) => {
    document.getElementById(id).className = active
      ? `py-2 rounded-xl border text-xs font-bold transition ${colorCls}`
      : 'py-2 rounded-xl border text-xs font-bold transition bg-obsidian text-slate-400 border-slate-700';
  };
  styleToggle('log-start-red', ui.logStarting === 'Red', 'bg-redAgent text-white border-redAgent');
  styleToggle('log-start-blue', ui.logStarting === 'Blue', 'bg-blueAgent text-white border-blueAgent');
  styleToggle('log-win-red', ui.logWinner === 'Red', 'bg-redAgent text-white border-redAgent');
  styleToggle('log-win-blue', ui.logWinner === 'Blue', 'bg-blueAgent text-white border-blueAgent');

  const rosterEl = document.getElementById('roster-manager-list');
  rosterEl.innerHTML = state.players
    .map((p) => {
      const games = engineData.stats[p]?.games || 0;
      const color = engineData.stats[p]?.color || '#f59e0b';
      const mapped = state.playerNames?.[p];
      const subLabel = ui.showGamertags && mapped ? `<span class="font-mono text-[10px] text-goldIntel/80 truncate">(${esc(mapped)})</span>` : '';
      return `
        <div class="flex items-center justify-between gap-2 p-2 rounded-xl bg-obsidian border border-slate-800 text-xs">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-2 h-2 rounded-full shrink-0" style="background:${color}"></span>
            <span class="font-semibold text-white truncate">${esc(dn(p))}</span>
            ${subLabel}
            <span class="font-mono text-[10px] text-slate-500">(${games}g)</span>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button type="button" data-setname="${esc(p)}" class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-goldIntel text-[10px] font-mono">Name</button>
            <button type="button" data-rename="${esc(p)}" class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-mono">Rename</button>
            ${games === 0 ? `<button type="button" data-remove="${esc(p)}" class="px-2 py-1 rounded bg-redAgent/15 text-redAgent text-[10px] font-mono">Remove</button>` : ''}
          </div>
        </div>
      `;
    })
    .join('');

  rosterEl.querySelectorAll('[data-setname]').forEach((btn) => {
    btn.addEventListener('click', () => promptSetDisplayName(ctx, btn.dataset.setname));
  });
  rosterEl.querySelectorAll('[data-rename]').forEach((btn) => {
    btn.addEventListener('click', () => promptRenamePlayer(ctx, btn.dataset.rename));
  });
  rosterEl.querySelectorAll('[data-remove]').forEach((btn) => {
    btn.addEventListener('click', () => removePlayer(ctx, btn.dataset.remove));
  });
}

export function assignPlayerToActiveSlot(ctx, p) {
  const { ui } = ctx;
  const wasInSame =
    (ui.activeSlot === 'redSpy' && ui.logRedSpy === p) ||
    (ui.activeSlot === 'blueSpy' && ui.logBlueSpy === p) ||
    (ui.activeSlot === 'redOps' && ui.logRedOps.has(p)) ||
    (ui.activeSlot === 'blueOps' && ui.logBlueOps.has(p));

  if (ui.logRedSpy === p) ui.logRedSpy = '';
  if (ui.logBlueSpy === p) ui.logBlueSpy = '';
  ui.logRedOps.delete(p);
  ui.logBlueOps.delete(p);

  if (!wasInSame) {
    if (ui.activeSlot === 'redSpy') { ui.logRedSpy = p; ui.activeSlot = 'redOps'; }
    else if (ui.activeSlot === 'blueSpy') { ui.logBlueSpy = p; ui.activeSlot = 'blueOps'; }
    else if (ui.activeSlot === 'redOps') ui.logRedOps.add(p);
    else if (ui.activeSlot === 'blueOps') ui.logBlueOps.add(p);
  }
  renderLogTab(ctx);
}

export function clearLoggerSlots(ctx) {
  const { ui } = ctx;
  ui.logRedSpy = '';
  ui.logBlueSpy = '';
  ui.logRedOps.clear();
  ui.logBlueOps.clear();
  ui.activeSlot = 'redSpy';
  renderLogTab(ctx);
}

export async function submitMatch(ctx, e) {
  e.preventDefault();
  const { ui, store } = ctx;
  const rOps = Array.from(ui.logRedOps);
  const bOps = Array.from(ui.logBlueOps);
  if (!ui.logRedSpy || !ui.logBlueSpy || !rOps.length || !bOps.length) {
    showToast('Assign both Spymasters and at least 1 Operative per team.', 'error');
    return;
  }

  const payload = {
    session: document.getElementById('log-session').value.trim() || 'Weekly Session',
    date: document.getElementById('log-date').value,
    startingTeam: ui.logStarting,
    winner: ui.logWinner,
    winType: document.getElementById('log-win-type').value,
    cardsRemaining: Number(document.getElementById('log-cards-left').value) || 0,
    redSpy: ui.logRedSpy,
    redOps: rOps,
    blueSpy: ui.logBlueSpy,
    blueOps: bOps,
    note: document.getElementById('log-note').value.trim(),
  };

  try {
    if (ui.editingMatchId) {
      await store.updateMatch(ui.editingMatchId, payload);
      cancelEditMatch(ctx, false);
      showToast('Match updated & synced live!', 'success');
    } else {
      await store.addMatch(payload);
      document.getElementById('log-note').value = '';
      clearLoggerSlots(ctx);
      showToast('Match recorded, synced & ML retrained!', 'success');
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

export function startEditMatch(ctx, id) {
  const { state, ui } = ctx;
  const m = state.matches.find((x) => x.id === id);
  if (!m) return;
  ui.editingMatchId = id;
  ui.logRedSpy = m.redSpy;
  ui.logRedOps = new Set(m.redOps);
  ui.logBlueSpy = m.blueSpy;
  ui.logBlueOps = new Set(m.blueOps);
  ui.logStarting = m.startingTeam;
  ui.logWinner = m.winner;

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

  renderLogTab(ctx);
  ctx.switchTab('log');
}

export function cancelEditMatch(ctx, rerender = true) {
  ctx.ui.editingMatchId = null;
  delete document.getElementById('log-session').dataset.touched;
  document.getElementById('logger-heading').textContent = 'Click-to-Assign Match Logger';
  document.getElementById('logger-submit-btn').textContent = 'Record Match & Sync Live';
  document.getElementById('cancel-edit-btn').classList.add('hidden');
  if (rerender) renderLogTab(ctx);
}

export function confirmDeleteMatch(ctx, id) {
  openConfirm(
    'Delete Match?',
    'This removes the match from Firebase and recalculates all historical Elo ratings and ML weights.',
    async () => {
      try {
        await ctx.store.deleteMatch(id);
        showToast('Match deleted.', 'info');
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  );
}

export async function addPlayer(ctx, e) {
  e.preventDefault();
  const input = document.getElementById('new-player-input');
  const name = input.value.trim();
  if (!name) return;
  try {
    await ctx.store.addPlayer(name);
    input.value = '';
    showToast(`Agent "${name}" added!`, 'success');
  } catch (err) {
    showToast(err.message, 'warning');
  }
}

export function promptSetDisplayName(ctx, tag) {
  const current = ctx.state.playerNames?.[tag] || '';
  const shown = ctx.displayName(tag);
  openConfirm(
    `Set Display Name for "${shown}"`,
    'Enter the safe real name shown by default (leave blank to fall back to generic Agent #):',
    async () => {
      const inp = document.getElementById('displayname-inline-input');
      const next = inp ? inp.value.trim() : '';
      try {
        await ctx.store.setPlayerDisplayName(tag, next);
        showToast(next ? `Display name set to "${next}".` : 'Display name cleared.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    },
    `<input id="displayname-inline-input" type="text" value="${esc(current)}" maxlength="30" placeholder="e.g. Alex" class="w-full mt-3 bg-obsidian border border-slate-600 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-goldIntel" />`
  );
}

export function promptRenamePlayer(ctx, oldName) {
  openConfirm(
    `Rename "${ctx.displayName(oldName)}"?`,
    `Enter a new gamertag below to update across all match history:`,
    async () => {
      const inp = document.getElementById('rename-inline-input');
      const newName = inp ? inp.value.trim() : '';
      if (!newName || newName === oldName) return;
      try {
        if (ctx.ui.visibleChartPlayers.has(oldName)) {
          ctx.ui.visibleChartPlayers.delete(oldName);
          ctx.ui.visibleChartPlayers.add(newName);
        }
        await ctx.store.renamePlayer(oldName, newName);
        showToast(`Renamed to "${newName}".`, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    },
    `<input id="rename-inline-input" type="text" value="${esc(oldName)}" maxlength="24" class="w-full mt-3 bg-obsidian border border-slate-600 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-goldIntel" />`
  );
}

export async function removePlayer(ctx, name) {
  try {
    await ctx.store.removePlayer(name);
    ctx.ui.visibleChartPlayers.delete(name);
    showToast(`Removed "${ctx.displayName(name)}".`, 'info');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

export function exportJSON(ctx) {
  downloadFile(
    `codenames-intel-v2-${new Date().toISOString().split('T')[0]}.json`,
    ctx.store.exportJson(),
    'application/json'
  );
  showToast('JSON exported!', 'success');
}

export function exportCSV(ctx) {
  downloadFile(
    `codenames-matches-${new Date().toISOString().split('T')[0]}.csv`,
    ctx.store.exportCsv((n) => ctx.displayName(n), (t) => ctx.sanitizeText(t)),
    'text/csv'
  );
  showToast('CSV exported!', 'success');
}

export async function importJSON(ctx, e) {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const norm = await ctx.store.importJson(await file.text());
    ctx.resetSeededUI();
    showToast(`Imported & synced ${norm.matches.length} matches!`, 'success');
  } catch (err) {
    showToast(err.message || 'Invalid JSON backup file.', 'error');
  } finally {
    e.target.value = '';
  }
}

export function confirmLoadSample(ctx) {
  openConfirm(
    'Load 32-Game Sample Season?',
    'This replaces your current Firebase/local data with the 8-week, 8-player sample season.',
    async () => {
      try {
        ctx.resetSeededUI();
        await ctx.store.loadSample();
        showToast('32-game sample season loaded & synced!', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  );
}

export function confirmClearAll(ctx) {
  openConfirm(
    'Clear All Matches?',
    'Wipes all recorded matches while keeping your player roster so you can start a fresh season.',
    async () => {
      try {
        await ctx.store.clearMatches();
        showToast('All matches cleared.', 'info');
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  );
}
