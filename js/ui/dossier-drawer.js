import { esc } from './dom-utils.js';

export function openDossier(ctx, name) {
  const { engineData, charts } = ctx;
  const p = engineData.stats[name];
  if (!p) return;

  const dn = (n) => ctx.displayName(n);
  const label = dn(name);

  document.getElementById('dossier-avatar').textContent = label.charAt(0).toUpperCase();
  document.getElementById('dossier-avatar').style.backgroundColor = p.color;
  document.getElementById('dossier-name').textContent = label;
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

  const mates = Object.values(engineData.teammateMap)
    .filter((m) => m.a === name && m.games >= 2)
    .sort((a, b) => b.wins / b.games - a.wins / a.games);
  const rivals = Object.values(engineData.rivalMap)
    .filter((r) => r.a === name && r.games >= 2)
    .sort((a, b) => b.wins / b.games - a.wins / a.games);

  const intelCard = (cardLabel, rec, accent) => `
    <div class="glass-card rounded-xl p-3">
      <div class="text-[10px] font-mono uppercase text-slate-400">${cardLabel}</div>
      <div class="font-display font-bold text-base ${accent} mt-0.5">${rec ? esc(dn(rec.b)) : '—'}</div>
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
  charts.renderDossierChart(p);
}

export function closeDossier() {
  const modal = document.getElementById('dossier-modal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}
