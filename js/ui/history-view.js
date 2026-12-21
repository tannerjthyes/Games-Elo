import { esc } from './dom-utils.js';

export function renderHistoryTab(ctx) {
  const { engineData, authState } = ctx;
  const sessSel = document.getElementById('hist-filter-session');
  const playSel = document.getElementById('hist-filter-player');
  const prevSess = sessSel.value || 'ALL';
  const prevPlay = playSel.value || 'ALL';
  const canEdit = authState.canEdit;

  const dn = (n) => ctx.displayName(n);

  sessSel.innerHTML =
    '<option value="ALL">All Sessions</option>' +
    engineData.sessions.map((s) => `<option value="${esc(s)}" ${s === prevSess ? 'selected' : ''}>${esc(s)}</option>`).join('');
  playSel.innerHTML =
    '<option value="ALL">All Players</option>' +
    engineData.allPlayers.map((p) => `<option value="${esc(p)}" ${p === prevPlay ? 'selected' : ''}>${esc(dn(p))}</option>`).join('');

  const fSess = sessSel.value;
  const fPlay = playSel.value;
  const fWin = document.getElementById('hist-filter-wintype').value;

  const filtered = [...engineData.sortedMatches].reverse().filter((m) => {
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
      const meta = engineData.matchMeta[m.id] || { redDelta: 0, blueDelta: 0 };
      [m.redSpy, ...m.redOps].forEach((p) => { netDelta[p] = (netDelta[p] || 0) + meta.redDelta; });
      [m.blueSpy, ...m.blueOps].forEach((p) => { netDelta[p] = (netDelta[p] || 0) + meta.blueDelta; });
      const sw = Math.abs(meta.redDelta);
      if (sw > maxSwing.delta) maxSwing = { delta: sw, winner: m.winner };
    });
    const mvp = Object.entries(netDelta).sort((a, b) => b[1] - a[1])[0];
    banner.classList.remove('hidden');
    banner.innerHTML = `
      <div><div class="text-[10px] font-mono uppercase text-goldIntel">${esc(fSess)} MVP</div><div class="text-base font-bold text-white">${mvp ? `${esc(dn(mvp[0]))} (${mvp[1] >= 0 ? '+' : ''}${mvp[1]} Elo)` : '—'}</div></div>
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
      const meta = engineData.matchMeta[m.id] || { redDelta: 0, blueDelta: 0 };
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
                <span class="px-1.5 py-0.5 rounded gold-badge font-mono">♛ ${esc(dn(m.redSpy))}</span>
                <span class="text-slate-300">${m.redOps.map((o) => esc(dn(o))).join(', ')}</span>
              </div>
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="font-mono font-bold text-blueAgent">BLUE (${bD})</span>
                ${m.startingTeam === 'Blue' ? '<span class="px-1.5 py-0.5 rounded bg-blueAgent/15 text-blueAgent text-[10px] font-mono">9w</span>' : ''}
                <span class="px-1.5 py-0.5 rounded gold-badge font-mono">♛ ${esc(dn(m.blueSpy))}</span>
                <span class="text-slate-300">${m.blueOps.map((o) => esc(dn(o))).join(', ')}</span>
              </div>
            </div>
            ${m.note ? `<p class="text-xs text-slate-400 italic">"${esc(ctx.sanitizeText(m.note))}"</p>` : ''}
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
    btn.addEventListener('click', () => ctx.startEditMatch(btn.dataset.editmatch));
  });
  list.querySelectorAll('[data-delmatch]').forEach((btn) => {
    btn.addEventListener('click', () => ctx.confirmDeleteMatch(btn.dataset.delmatch));
  });
}
