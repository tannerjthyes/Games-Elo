import { AutoBalancer } from '../auto-balancer.js';
import { esc, showToast } from './dom-utils.js';

export function renderPredictorTab(ctx) {
  const { engineData, mlModel, ui, charts } = ctx;
  const players = engineData.allPlayers;
  const rSel = document.getElementById('pred-red-spy');
  const bSel = document.getElementById('pred-blue-spy');
  if (!players.includes(ui.predRedSpy)) ui.predRedSpy = players[0] || '';
  if (!players.includes(ui.predBlueSpy)) ui.predBlueSpy = players[1] || '';

  const dn = (n) => ctx.displayName(n);
  const spyOptLabel = (p) => {
    const st = engineData.stats[p];
    return st ? `${esc(dn(p))} (Eff Spy ${st.effSpyElo} | ±${st.spyRD})` : esc(dn(p));
  };

  rSel.innerHTML = players
    .map((p) => `<option value="${esc(p)}" ${p === ui.predRedSpy ? 'selected' : ''}>${spyOptLabel(p)}</option>`)
    .join('');
  bSel.innerHTML = players
    .map((p) => `<option value="${esc(p)}" ${p === ui.predBlueSpy ? 'selected' : ''}>${spyOptLabel(p)}</option>`)
    .join('');

  document.getElementById('pred-start-red').className =
    ui.predStarting === 'Red'
      ? 'px-2.5 py-1 rounded-lg text-[11px] font-mono border bg-redAgent text-white border-redAgent font-bold'
      : 'px-2.5 py-1 rounded-lg text-[11px] font-mono border bg-obsidian text-slate-400 border-slate-700';
  document.getElementById('pred-start-blue').className =
    ui.predStarting === 'Blue'
      ? 'px-2.5 py-1 rounded-lg text-[11px] font-mono border bg-blueAgent text-white border-blueAgent font-bold'
      : 'px-2.5 py-1 rounded-lg text-[11px] font-mono border bg-obsidian text-slate-400 border-slate-700';

  const renderOpChips = (team, containerId) => {
    const el = document.getElementById(containerId);
    el.innerHTML = players
      .map((p) => {
        const disabled = p === ui.predRedSpy || p === ui.predBlueSpy;
        const active = team === 'Red' ? ui.predRedOps.has(p) : ui.predBlueOps.has(p);
        const activeCls = team === 'Red' ? 'bg-redAgent text-white border-redAgent' : 'bg-blueAgent text-white border-blueAgent';
        const cls = disabled
          ? 'bg-slate-900/40 border-slate-800 text-slate-600 cursor-not-allowed'
          : active
          ? activeCls
          : 'bg-obsidian border-slate-700 text-slate-300 hover:border-slate-500';
        const st = engineData.stats[p];
        const tip = st ? `Eff Op ${st.effOpElo} (±${st.opRD}) | Form ${st.formDelta5 >= 0 ? '+' : ''}${st.formDelta5.toFixed(1)}` : '';
        return `<button type="button" title="${tip}" ${disabled ? 'disabled' : ''} data-predop="${esc(p)}" class="px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition ${cls}">${esc(dn(p))}</button>`;
      })
      .join('');

    el.querySelectorAll('[data-predop]').forEach((btn) => {
      btn.addEventListener('click', () => togglePredOp(ctx, team, btn.dataset.predop));
    });
  };
  renderOpChips('Red', 'pred-red-ops');
  renderOpChips('Blue', 'pred-blue-ops');

  // Walk-Forward Diagnostics + Tier-2 Gate + Pure Joint-Elo Baseline
  const elo = mlModel.eloBaseline || {};
  const gateEl = document.getElementById('diag-gate');
  if (gateEl) gateEl.textContent = `Tier-2 Gate: ${mlModel.tier2GatePct}%`;
  document.getElementById('diag-lambda').textContent = `Auto λ: ${mlModel.bestLambda.toFixed(1)}`;
  document.getElementById('diag-phase-badge').textContent = `${mlModel.phase} (${mlModel.sampleSize} Games)`;
  document.getElementById('diag-samples').textContent = `${mlModel.evalCount} / ${mlModel.sampleSize}`;
  document.getElementById('diag-acc').textContent = mlModel.accuracy !== null ? `${mlModel.accuracy.toFixed(1)}%` : '—';
  document.getElementById('diag-brier').textContent = mlModel.brier !== null ? mlModel.brier.toFixed(3) : '—';
  document.getElementById('diag-logloss').textContent = mlModel.logLoss !== null ? mlModel.logLoss.toFixed(3) : '—';

  document.getElementById('diag-elo-acc').textContent = `Pure Elo: ${elo.accuracy != null ? elo.accuracy.toFixed(1) + '%' : '—'}`;
  document.getElementById('diag-elo-brier').textContent = `Pure Elo: ${elo.brier != null ? elo.brier.toFixed(3) : '—'}`;
  document.getElementById('diag-elo-logloss').textContent = `Pure Elo: ${elo.logLoss != null ? elo.logLoss.toFixed(3) : '—'}`;

  const balWrap = document.getElementById('balancer-player-chips');
  balWrap.innerHTML = players
    .map((p) => {
      const on = ui.balancerAttendees.has(p);
      return `<button type="button" data-balp="${esc(p)}" class="px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
        on ? 'bg-goldIntel text-obsidian border-goldIntel' : 'bg-obsidian border-slate-700 text-slate-300'
      }">${esc(dn(p))}</button>`;
    })
    .join('');
  balWrap.querySelectorAll('[data-balp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = btn.dataset.balp;
      if (ui.balancerAttendees.has(p)) ui.balancerAttendees.delete(p);
      else if (ui.balancerAttendees.size < 10) ui.balancerAttendees.add(p);
      renderPredictorTab(ctx);
    });
  });

  updatePredictionUI(ctx);
  if (ui.tab === 'predictor') charts.renderFeatureWeights(mlModel);
}

export function onPredSpyChange(ctx, team) {
  const { ui } = ctx;
  if (team === 'Red') {
    ui.predRedSpy = document.getElementById('pred-red-spy').value;
    ui.predRedOps.delete(ui.predRedSpy);
    ui.predBlueOps.delete(ui.predRedSpy);
  } else {
    ui.predBlueSpy = document.getElementById('pred-blue-spy').value;
    ui.predBlueOps.delete(ui.predBlueSpy);
    ui.predRedOps.delete(ui.predBlueSpy);
  }
  document.getElementById('fairest-swap-box').classList.add('hidden');
  renderPredictorTab(ctx);
}

export function togglePredOp(ctx, team, p) {
  const { ui } = ctx;
  if (team === 'Red') {
    if (ui.predRedOps.has(p)) ui.predRedOps.delete(p);
    else if (ui.predRedOps.size < 3) {
      ui.predBlueOps.delete(p);
      ui.predRedOps.add(p);
    }
  } else {
    if (ui.predBlueOps.has(p)) ui.predBlueOps.delete(p);
    else if (ui.predBlueOps.size < 3) {
      ui.predRedOps.delete(p);
      ui.predBlueOps.add(p);
    }
  }
  document.getElementById('fairest-swap-box').classList.add('hidden');
  renderPredictorTab(ctx);
}

export function updatePredictionUI(ctx) {
  const { ui, mlModel } = ctx;
  const rOps = Array.from(ui.predRedOps);
  const bOps = Array.from(ui.predBlueOps);
  const warn = document.getElementById('pred-warning');

  if (!ui.predRedSpy || !ui.predBlueSpy || ui.predRedSpy === ui.predBlueSpy || !rOps.length || !bOps.length) {
    warn.textContent = 'Select distinct Spymasters and at least 1 Operative per side.';
    warn.classList.remove('hidden');
    return;
  }
  warn.classList.add('hidden');

  const res = mlModel.predict(ui.predRedSpy, rOps, ui.predBlueSpy, bOps, ui.predStarting);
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

export function suggestFairestSwap(ctx) {
  const { ui, mlModel } = ctx;
  const rOps = Array.from(ui.predRedOps);
  const bOps = Array.from(ui.predBlueOps);
  if (!ui.predRedSpy || !ui.predBlueSpy || !rOps.length || !bOps.length) return;

  let best = null;
  const currDiff = Math.abs(
    mlModel.predict(ui.predRedSpy, rOps, ui.predBlueSpy, bOps, ui.predStarting).redProb - 0.5
  );

  const testSwap = (rSpy, ro, bSpy, bo, desc) => {
    const p = mlModel.predict(rSpy, ro, bSpy, bo, ui.predStarting).redProb;
    const d = Math.abs(p - 0.5);
    if (d < currDiff && (!best || d < best.diff)) {
      best = { rSpy, rOps: ro, bSpy, bOps: bo, redProb: p, diff: d, desc };
    }
  };

  const dn = (n) => ctx.displayName(n);
  testSwap(ui.predBlueSpy, rOps, ui.predRedSpy, bOps, `Swap Spymasters (${dn(ui.predRedSpy)} ↔ ${dn(ui.predBlueSpy)})`);
  rOps.forEach((ro, i) => {
    bOps.forEach((bo, j) => {
      const newR = [...rOps];
      newR[i] = bo;
      const newB = [...bOps];
      newB[j] = ro;
      testSwap(ui.predRedSpy, newR, ui.predBlueSpy, newB, `Swap Operatives (${dn(ro)} ↔ ${dn(bo)})`);
    });
  });

  const box = document.getElementById('fairest-swap-box');
  if (!best) {
    showToast('This matchup is already as balanced as any single swap allows!', 'info');
    box.classList.add('hidden');
    return;
  }
  ui.lastSuggestedSwap = best;
  document.getElementById('fairest-swap-text').innerHTML = `<strong>Suggested Swap:</strong> ${esc(best.desc)} → Shifts odds to <strong>Red ${(best.redProb * 100).toFixed(1)}% / Blue ${((1 - best.redProb) * 100).toFixed(1)}%</strong>.`;
  box.classList.remove('hidden');
}

export function applyFairestSwap(ctx) {
  const { ui } = ctx;
  if (!ui.lastSuggestedSwap) return;
  const s = ui.lastSuggestedSwap;
  ui.predRedSpy = s.rSpy;
  ui.predRedOps = new Set(s.rOps);
  ui.predBlueSpy = s.bSpy;
  ui.predBlueOps = new Set(s.bOps);
  document.getElementById('fairest-swap-box').classList.add('hidden');
  renderPredictorTab(ctx);
  showToast('Applied fairest swap!', 'success');
}

export function sendPredToLogger(ctx) {
  const { ui } = ctx;
  ctx.requireEdit(() => {
    ui.logRedSpy = ui.predRedSpy;
    ui.logRedOps = new Set(ui.predRedOps);
    ui.logBlueSpy = ui.predBlueSpy;
    ui.logBlueOps = new Set(ui.predBlueOps);
    ui.logStarting = ui.predStarting;
    ctx.renderLogTab();
    ctx.switchTab('log');
    showToast('Lineup loaded into Match Logger!', 'success');
  });
}

export function runAutoBalancer(ctx) {
  const { ui, engineData, mlModel } = ctx;
  const dn = (n) => ctx.displayName(n);
  const attendees = Array.from(ui.balancerAttendees).filter((p) => engineData.stats[p]);
  if (attendees.length < 4 || attendees.length > 10) {
    showToast('Select between 4 and 10 attendees.', 'warning');
    return;
  }
  const lastMatch = engineData.sortedMatches[engineData.sortedMatches.length - 1] || null;
  const opts = {
    avoidSpies: document.getElementById('bal-avoid-spies').checked,
    avoidMates: document.getElementById('bal-avoid-mates').checked,
  };
  const res = AutoBalancer.generate(attendees, mlModel, lastMatch, opts);
  const cards = res.fairest.map((c, i) => ({ ...c, label: `Fairest #${i + 1}`, cls: 'border-emeraldOk/35 text-emeraldOk' }));
  if (res.rivalry) cards.push({ ...res.rivalry, label: 'High-Variance Rivalry', cls: 'border-goldIntel/40 text-goldIntel' });
  ui.lastBalancerCards = cards;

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
          <div class="text-xs text-slate-300"><span class="text-redAgent font-mono font-bold">RED:</span> <strong>${esc(dn(c.rSpy))}</strong> (Spy) + ${c.rOps.map((o) => esc(dn(o))).join(', ')}</div>
          <div class="text-xs text-slate-300 mt-1"><span class="text-blueAgent font-mono font-bold">BLUE:</span> <strong>${esc(dn(c.bSpy))}</strong> (Spy) + ${c.bOps.map((o) => esc(dn(o))).join(', ')}</div>
        </div>
        <button type="button" data-balcard="${idx}" class="w-full py-2 rounded-lg bg-slate-800 hover:bg-goldIntel hover:text-obsidian text-xs font-semibold text-goldIntel transition">
          Play &amp; Log This Matchup →
        </button>
      </div>
    `)
    .join('');

  container.querySelectorAll('[data-balcard]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const c = ui.lastBalancerCards[Number(btn.dataset.balcard)];
      if (!c) return;
      ctx.requireEdit(() => {
        ui.logRedSpy = c.rSpy;
        ui.logRedOps = new Set(c.rOps);
        ui.logBlueSpy = c.bSpy;
        ui.logBlueOps = new Set(c.bOps);
        ui.logStarting = 'Red';
        ctx.renderLogTab();
        ctx.switchTab('log');
        showToast('Balanced matchup loaded into Logger!', 'success');
      });
    });
  });
}
