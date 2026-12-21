import { esc } from './dom-utils.js';

export function renderChemistryTab(ctx) {
  const { engineData, ui } = ctx;

  ['spyOp', 'opOp', 'teammates', 'rivals'].forEach((m) => {
    const btn = document.getElementById(`hm-btn-${m}`);
    if (!btn) return;
    btn.className =
      ui.heatmapMode === m
        ? 'px-3 py-1.5 rounded-lg transition bg-goldIntel text-obsidian font-bold'
        : 'px-3 py-1.5 rounded-lg transition text-slate-400 hover:text-white';
  });
  [1, 2, 3].forEach((n) => {
    const btn = document.getElementById(`comp-min-${n}`);
    btn.className =
      ui.compMinGames === n
        ? 'px-2.5 py-1 rounded-lg transition bg-goldIntel text-obsidian font-bold'
        : 'px-2.5 py-1 rounded-lg transition text-slate-400 hover:text-white';
  });

  const sub = document.getElementById('heatmap-subtitle');
  if (ui.heatmapMode === 'spyOp') {
    sub.textContent = 'Rows = Spymaster, Columns = Operative. Hover any cell for W-L record and Synergy Lift.';
  } else if (ui.heatmapMode === 'opOp') {
    sub.textContent = 'Win % when Row Agent and Column Agent play together as Operatives. Hover for Op ↔ Op Synergy Lift.';
  } else if (ui.heatmapMode === 'teammates') {
    sub.textContent = 'Win % when Row Agent and Column Agent play on the same team (any role).';
  } else {
    sub.textContent = 'Head-to-Head Win % of Row Agent when facing Column Agent as an opponent.';
  }

  const dn = (n) => ctx.displayName(n);
  const players = engineData.allPlayers;
  const container = document.getElementById('chemistry-heatmap-container');
  if (!players.length) {
    container.innerHTML = '<div class="p-6 text-center text-slate-400 text-xs">No player data available.</div>';
  } else {
    let html = '<table class="w-full border-collapse text-center font-mono text-xs"><thead><tr><th class="p-2 text-left text-slate-500 text-[10px] uppercase">Row \\ Col</th>';
    players.forEach((c) => { html += `<th class="p-2 text-slate-300 font-semibold">${esc(dn(c))}</th>`; });
    html += '</tr></thead><tbody>';

    players.forEach((r) => {
      html += `<tr><td class="p-2 text-left font-semibold text-white whitespace-nowrap">${esc(dn(r))}</td>`;
      players.forEach((c) => {
        if (r === c) {
          html += '<td class="p-1.5"><div class="h-10 rounded-lg bg-obsidian/60 border border-slate-800/60 flex items-center justify-center text-slate-700">—</div></td>';
          return;
        }
        let rec = null;
        let tooltip = '';
        const rName = dn(r);
        const cName = dn(c);
        if (ui.heatmapMode === 'spyOp') {
          rec = engineData.spyOpMap[`${r}→${c}`];
          if (rec) {
            const wp = (rec.wins / rec.games) * 100;
            const base = ((engineData.stats[r]?.spyWinPct ?? 50) + (engineData.stats[c]?.opWinPct ?? 50)) / 2;
            const lift = wp - base;
            tooltip = `${rName} (Spy) → ${cName} (Op): ${rec.wins}W-${rec.losses}L (${wp.toFixed(0)}%) | Lift: ${lift >= 0 ? '+' : ''}${lift.toFixed(1)}%`;
          }
        } else if (ui.heatmapMode === 'opOp') {
          rec = engineData.opPairMap[`${r}||${c}`];
          if (rec) {
            const wp = (rec.wins / rec.games) * 100;
            const base = ((engineData.stats[r]?.opWinPct ?? 50) + (engineData.stats[c]?.opWinPct ?? 50)) / 2;
            const lift = wp - base;
            tooltip = `${rName} + ${cName} (Ops): ${rec.wins}W-${rec.losses}L (${wp.toFixed(0)}%) | Op Lift: ${lift >= 0 ? '+' : ''}${lift.toFixed(1)}%`;
          }
        } else if (ui.heatmapMode === 'teammates') {
          rec = engineData.teammateMap[`${r}||${c}`];
          if (rec) tooltip = `${rName} + ${cName} Teammates: ${rec.wins}W-${rec.losses}L (${((rec.wins / rec.games) * 100).toFixed(0)}%)`;
        } else {
          rec = engineData.rivalMap[`${r}||${c}`];
          if (rec) tooltip = `${rName} vs ${cName}: ${rec.wins}W-${rec.losses}L (${((rec.wins / rec.games) * 100).toFixed(0)}%)`;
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

  const eligibleDuos = engineData.spyOpPairs.filter((d) => d.games >= 2);
  const bestDuos = eligibleDuos.slice(0, 4);
  const worstDuos = [...eligibleDuos].reverse().slice(0, 4);

  const renderDuoCard = (d) => `
    <div class="p-3 rounded-xl bg-obsidian border border-slate-800 flex items-center justify-between gap-2">
      <div>
        <div class="text-xs font-semibold text-white">
          <span class="text-purple-300 font-mono">SPY:</span> ${esc(dn(d.spy))} <span class="text-slate-500">→</span> ${esc(dn(d.op))}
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

  const comps = engineData.exactComps.filter((c) => c.games >= ui.compMinGames);
  document.getElementById('exact-compositions-tbody').innerHTML = comps.length
    ? comps
        .map((c) => `
          <tr class="hover:bg-surfaceElev/60 transition">
            <td class="py-3 px-4">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="px-2 py-0.5 rounded text-[11px] font-mono font-bold gold-badge">SPY: ${esc(dn(c.spy))}</span>
                <span class="text-slate-500">→</span>
                ${c.ops.map((o) => `<span class="px-2 py-0.5 rounded bg-slate-800 text-slate-200 text-xs">${esc(dn(o))}</span>`).join('')}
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
    : `<tr><td colspan="6" class="py-6 text-center text-slate-500 text-xs">No exact lineups match ${ui.compMinGames}+ games.</td></tr>`;
}
