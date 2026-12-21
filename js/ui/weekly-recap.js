import { esc } from './dom-utils.js';

export function renderWeeklyRecap(ctx) {
  const { engineData, ui } = ctx;
  const sessions = engineData.sessions;
  const pillsEl = document.getElementById('weekly-recap-pills');
  const statsEl = document.getElementById('weekly-recap-stats');
  const playersEl = document.getElementById('weekly-recap-players');
  const matchesEl = document.getElementById('weekly-recap-matches');
  const prevBtn = document.getElementById('recap-prev-btn');
  const nextBtn = document.getElementById('recap-next-btn');

  if (!pillsEl || !statsEl || !playersEl || !matchesEl) return;

  if (!sessions.length) {
    pillsEl.innerHTML = '';
    statsEl.innerHTML = '';
    playersEl.innerHTML = '';
    matchesEl.innerHTML = '<div class="col-span-2 text-xs text-slate-400 py-4 text-center">No sessions recorded yet.</div>';
    if (prevBtn) prevBtn.disabled = true;
    if (nextBtn) nextBtn.disabled = true;
    return;
  }

  if (!ui.recapWeek || !sessions.includes(ui.recapWeek)) {
    ui.recapWeek = sessions[sessions.length - 1];
  }

  const activeIdx = sessions.indexOf(ui.recapWeek);
  if (prevBtn) {
    prevBtn.disabled = activeIdx <= 0;
    prevBtn.classList.toggle('opacity-40', activeIdx <= 0);
  }
  if (nextBtn) {
    nextBtn.disabled = activeIdx >= sessions.length - 1;
    nextBtn.classList.toggle('opacity-40', activeIdx >= sessions.length - 1);
  }

  pillsEl.innerHTML = sessions
    .map((s) => {
      const active = s === ui.recapWeek;
      return `<button type="button" data-recapweek="${esc(s)}" class="px-3 py-1.5 rounded-xl text-xs font-mono border transition ${
        active
          ? 'bg-goldIntel text-obsidian border-goldIntel font-bold shadow'
          : 'bg-obsidian border-slate-700 text-slate-300 hover:border-slate-500'
      }">${esc(s)}</button>`;
    })
    .join('');

  pillsEl.querySelectorAll('[data-recapweek]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.recapWeek = btn.dataset.recapweek;
      renderWeeklyRecap(ctx);
    });
  });

  const weekMatches = engineData.sortedMatches.filter((m) => (m.session || 'Unassigned') === ui.recapWeek);
  const playerMap = {};
  let redWins = 0;
  let blueWins = 0;
  let assassinCount = 0;
  let biggestSwing = { delta: 0, winner: '—' };

  weekMatches.forEach((m) => {
    const meta = engineData.matchMeta[m.id] || { redDelta: 0, blueDelta: 0 };
    if (m.winner === 'Red') redWins++;
    else blueWins++;
    if (m.winType === 'Opponent Hit Assassin') assassinCount++;

    const sw = Math.abs(meta.redDelta);
    if (sw > biggestSwing.delta) biggestSwing = { delta: sw, winner: m.winner };

    const addPlayerStat = (name, won, delta) => {
      if (!name) return;
      if (!playerMap[name]) playerMap[name] = { name, wins: 0, losses: 0, netDelta: 0 };
      if (won) playerMap[name].wins++;
      else playerMap[name].losses++;
      playerMap[name].netDelta += delta;
    };

    [m.redSpy, ...m.redOps].forEach((p) => addPlayerStat(p, m.winner === 'Red', meta.redDelta));
    [m.blueSpy, ...m.blueOps].forEach((p) => addPlayerStat(p, m.winner === 'Blue', meta.blueDelta));
  });

  const weekPlayers = Object.values(playerMap).sort((a, b) => b.netDelta - a.netDelta || b.wins - a.wins);
  const mvp = weekPlayers[0];
  const dates = [...new Set(weekMatches.map((m) => m.date).filter(Boolean))];
  const dateLabel = dates.length > 1 ? `${dates[0]} → ${dates[dates.length - 1]}` : dates[0] || '—';

  const dn = (n) => ctx.displayName(n);

  statsEl.innerHTML = `
    <div class="p-3.5 rounded-xl bg-obsidian border border-goldIntel/35">
      <div class="text-[10px] font-mono uppercase text-goldIntel">${esc(ui.recapWeek)} MVP</div>
      <div class="font-display font-bold text-base text-white mt-0.5 truncate">${mvp ? esc(dn(mvp.name)) : '—'}</div>
      <div class="text-[11px] font-mono text-slate-400">${mvp ? `${mvp.netDelta >= 0 ? '+' : ''}${mvp.netDelta} Elo (${mvp.wins}W-${mvp.losses}L)` : 'No games'}</div>
    </div>
    <div class="p-3.5 rounded-xl bg-obsidian border border-slate-800">
      <div class="text-[10px] font-mono uppercase text-slate-400">Operations</div>
      <div class="font-display font-bold text-base text-white mt-0.5">${weekMatches.length} Games</div>
      <div class="text-[11px] font-mono text-slate-400">${esc(dateLabel)}</div>
    </div>
    <div class="p-3.5 rounded-xl bg-obsidian border border-slate-800">
      <div class="text-[10px] font-mono uppercase text-slate-400">Red vs Blue</div>
      <div class="font-display font-bold text-base mt-0.5"><span class="text-redAgent">${redWins}W</span> <span class="text-slate-600">/</span> <span class="text-blueAgent">${blueWins}W</span></div>
      <div class="text-[11px] font-mono text-slate-400">${assassinCount} Assassin finish${assassinCount === 1 ? '' : 'es'}</div>
    </div>
    <div class="p-3.5 rounded-xl bg-obsidian border border-blueAgent/35">
      <div class="text-[10px] font-mono uppercase text-blueAgent">Biggest Swing</div>
      <div class="font-display font-bold text-base text-white mt-0.5">${biggestSwing.delta ? `+${biggestSwing.delta} Elo` : '—'}</div>
      <div class="text-[11px] font-mono text-slate-400">${biggestSwing.delta ? `${biggestSwing.winner} Team Victory` : '—'}</div>
    </div>
  `;

  playersEl.innerHTML = weekPlayers
    .map((p) => {
      const color = engineData.stats[p.name]?.color || '#f59e0b';
      const deltaCls = p.netDelta > 0 ? 'text-emeraldOk' : p.netDelta < 0 ? 'text-redAgent' : 'text-slate-400';
      return `<button type="button" data-recapdossier="${esc(p.name)}" class="px-3 py-1.5 rounded-xl bg-obsidian border border-slate-800 hover:border-goldIntel/50 flex items-center gap-2 text-xs transition">
        <span class="w-2 h-2 rounded-full shrink-0" style="background:${color}"></span>
        <span class="font-semibold text-white">${esc(dn(p.name))}</span>
        <span class="font-mono text-[11px] text-slate-400">${p.wins}W-${p.losses}L</span>
        <span class="font-mono text-[11px] font-bold ${deltaCls}">${p.netDelta >= 0 ? '+' : ''}${p.netDelta}</span>
      </button>`;
    })
    .join('');

  playersEl.querySelectorAll('[data-recapdossier]').forEach((btn) => {
    btn.addEventListener('click', () => ctx.openDossier(btn.dataset.recapdossier));
  });

  matchesEl.innerHTML = [...weekMatches]
    .reverse()
    .map((m) => {
      const meta = engineData.matchMeta[m.id] || { redDelta: 0, blueDelta: 0 };
      const rD = `${meta.redDelta >= 0 ? '+' : ''}${meta.redDelta}`;
      const bD = `${meta.blueDelta >= 0 ? '+' : ''}${meta.blueDelta}`;
      const winBadge =
        m.winner === 'Red'
          ? '<span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-redAgent/20 text-redAgent border border-redAgent/40">RED WIN</span>'
          : '<span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-blueAgent/20 text-blueAgent border border-blueAgent/40">BLUE WIN</span>';
      const wtBadge =
        m.winType === 'Opponent Hit Assassin'
          ? '<span class="px-2 py-0.5 rounded text-[10px] font-mono assassin-badge">☠ Assassin</span>'
          : `<span class="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-800 text-slate-300">${esc(m.winType)}</span>`;

      return `
        <div class="p-3.5 rounded-xl bg-obsidian border border-slate-800 space-y-2 text-xs">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-1.5">
              ${winBadge}
              ${wtBadge}
            </div>
            <span class="font-mono text-[11px] text-slate-400">${esc(m.date)} • ${m.cardsRemaining ?? 0} left</span>
          </div>
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="font-mono font-bold text-redAgent">RED (${rD})</span>
              <span class="px-1.5 py-0.5 rounded gold-badge font-mono text-[11px]">♛ ${esc(dn(m.redSpy))}</span>
              <span class="text-slate-300">${m.redOps.map((o) => esc(dn(o))).join(', ')}</span>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="font-mono font-bold text-blueAgent">BLUE (${bD})</span>
              <span class="px-1.5 py-0.5 rounded gold-badge font-mono text-[11px]">♛ ${esc(dn(m.blueSpy))}</span>
              <span class="text-slate-300">${m.blueOps.map((o) => esc(dn(o))).join(', ')}</span>
            </div>
          </div>
          ${m.note ? `<p class="text-[11px] text-slate-400 italic">"${esc(ctx.sanitizeText(m.note))}"</p>` : ''}
        </div>
      `;
    })
    .join('');
}

export function stepRecapWeek(ctx, dir) {
  const sessions = ctx.engineData?.sessions || [];
  if (!sessions.length) return;
  const idx = sessions.indexOf(ctx.ui.recapWeek);
  const nextIdx = Math.max(0, Math.min(sessions.length - 1, (idx === -1 ? sessions.length - 1 : idx) + dir));
  ctx.ui.recapWeek = sessions[nextIdx];
  renderWeeklyRecap(ctx);
}
