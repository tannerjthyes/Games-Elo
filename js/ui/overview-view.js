import { esc } from './dom-utils.js';
import { renderWeeklyRecap } from './weekly-recap.js';

export function renderOverviewTab(ctx) {
  const { engineData, mlModel, ui, charts } = ctx;
  const s = engineData.summary;
  const players = Object.values(engineData.stats);

  document.getElementById('kpi-games').textContent = s.total;
  document.getElementById('kpi-sessions').textContent = `${engineData.sessions.length} Weekly Sessions`;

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

  const dn = (n) => ctx.displayName(n);

  document.getElementById('kpi-top-overall').textContent = byOverall[0] ? dn(byOverall[0].name) : '—';
  document.getElementById('kpi-top-overall-val').textContent = byOverall[0]
    ? `${byOverall[0].overallElo} (±${byOverall[0].overallRD})`
    : '—';
  document.getElementById('kpi-top-spy').textContent = bySpy[0] ? dn(bySpy[0].name) : '—';
  document.getElementById('kpi-top-spy-val').textContent = bySpy[0]
    ? `Eff ${bySpy[0].effSpyElo} (±${bySpy[0].spyRD})`
    : '—';
  document.getElementById('kpi-top-op').textContent = byOp[0] ? dn(byOp[0].name) : '—';
  document.getElementById('kpi-top-op-val').textContent = byOp[0]
    ? `Eff ${byOp[0].effOpElo} (±${byOp[0].opRD})`
    : '—';

  document.getElementById('kpi-ml-phase').textContent = mlModel.phase;
  document.getElementById('kpi-ml-acc').textContent =
    mlModel.accuracy !== null ? `OOS Acc: ${mlModel.accuracy.toFixed(1)}%` : 'Awaiting data';

  const topDuo = engineData.spyOpPairs.find((d) => d.games >= 2);
  const topAssassin = [...players].filter((p) => p.games >= 3).sort((a, b) => b.assassinPct - a.assassinPct)[0];
  const supCards = [
    { title: 'Mastermind', sub: 'Top Eff. Spy Elo', val: bySpy[0] ? dn(bySpy[0].name) : '—', meta: bySpy[0] ? `Eff ${bySpy[0].effSpyElo} (${bySpy[0].spyReliability}% conf)` : '—', cls: 'border-purple-500/35 text-purple-300' },
    { title: 'Field Ace', sub: 'Top Eff. Op Elo', val: byOp[0] ? dn(byOp[0].name) : '—', meta: byOp[0] ? `Eff ${byOp[0].effOpElo} (${byOp[0].opReliability}% conf)` : '—', cls: 'border-emeraldOk/35 text-emeraldOk' },
    { title: 'Dynamic Duo', sub: 'Highest Synergy Lift', val: topDuo ? `${dn(topDuo.spy)} → ${dn(topDuo.op)}` : '—', meta: topDuo ? `+${topDuo.synergyLift.toFixed(1)}% lift` : 'Need 2+ games', cls: 'border-goldIntel/35 text-goldIntel' },
    { title: 'Biggest Upset', sub: 'Single-Game Swing', val: s.biggestUpset ? `${s.biggestUpset.winner} (+${s.biggestUpset.delta})` : '—', meta: s.biggestUpset ? s.biggestUpset.match.session : '—', cls: 'border-blueAgent/35 text-blueAgent' },
    { title: 'Assassin Magnet', sub: 'Highest Assassin Loss %', val: topAssassin ? dn(topAssassin.name) : '—', meta: topAssassin ? `${topAssassin.assassinPct.toFixed(0)}% (${topAssassin.assassinLosses}x)` : '—', cls: 'border-slate-600 text-slate-300' },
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
  const dir = ui.sortAsc ? 1 : -1;
  players.sort((a, b) => {
    if (ui.sortBy === 'name') return dir * dn(a.name).localeCompare(dn(b.name));
    return dir * ((a[ui.sortBy] ?? -999) - (b[ui.sortBy] ?? -999));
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
                <span class="font-semibold text-white group-hover:text-goldIntel underline decoration-slate-700 group-hover:decoration-goldIntel transition">${esc(dn(p.name))}</span>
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
      btn.addEventListener('click', () => ctx.openDossier(btn.dataset.dossier));
    });
  }

  ['overall', 'spy', 'op'].forEach((m) => {
    const btn = document.getElementById(`elo-mode-${m}`);
    btn.className =
      ui.eloChartMode === m
        ? 'px-2.5 py-1 rounded-lg transition bg-goldIntel text-obsidian font-bold'
        : 'px-2.5 py-1 rounded-lg transition text-slate-400 hover:text-white';
  });

  const pillWrap = document.getElementById('chart-player-pills');
  pillWrap.innerHTML = Object.values(engineData.stats)
    .map((p) => {
      const on = ui.visibleChartPlayers.has(p.name);
      return `<button type="button" data-chartplayer="${esc(p.name)}" class="px-2 py-1 rounded-lg text-[11px] font-mono border flex items-center gap-1.5 transition ${
        on ? 'bg-slate-800 border-slate-600 text-white' : 'bg-obsidian border-slate-800 text-slate-500'
      }"><span class="w-2 h-2 rounded-full" style="background:${on ? p.color : '#475569'}"></span>${esc(dn(p.name))}</button>`;
    })
    .join('');

  pillWrap.querySelectorAll('[data-chartplayer]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const name = btn.dataset.chartplayer;
      if (ui.visibleChartPlayers.has(name)) ui.visibleChartPlayers.delete(name);
      else ui.visibleChartPlayers.add(name);
      renderOverviewTab(ctx);
    });
  });

  if (ui.tab === 'overview') {
    charts.renderEloTrajectory(engineData, ui.eloChartMode, ui.visibleChartPlayers, dn);
    charts.renderRoleWinChart(engineData, dn);
  }

  renderWeeklyRecap(ctx);
}

export function setOverviewSort(ctx, field) {
  const { ui } = ctx;
  if (ui.sortBy === field) ui.sortAsc = !ui.sortAsc;
  else {
    ui.sortBy = field;
    ui.sortAsc = field === 'name';
  }
  const sel = document.getElementById('lb-sort-select');
  if ([...sel.options].some((o) => o.value === field)) sel.value = field;
  renderOverviewTab(ctx);
}
