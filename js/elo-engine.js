const BASE = 1200;
const K_OVERALL = 28;
const K_SPY = 32;
const K_OP = 26;

const INIT_RD_OVERALL = 140;
const INIT_RD_ROLE = 160;
const MIN_RD_OVERALL = 45;
const MIN_RD_ROLE = 50;
const RD_OBS_NOISE = 230;
const RD_REF = 90;
const ROLE_TAU = 6;
const OVERALL_TAU = 4;
const FORM_TAU = 3;
const ASSASSIN_TAU = 10;

const OP_MEAN_WEIGHT = 0.65;
const OP_MAX_WEIGHT = 0.35;

const GLICKO_Q = Math.LN10 / 400;

function decayRD(rd, minRd) {
  const next = 1 / Math.sqrt(1 / (rd * rd) + 1 / (RD_OBS_NOISE * RD_OBS_NOISE));
  return Math.max(minRd, next);
}

function dynamicK(baseK, rd) {
  const mult = Math.max(0.65, Math.min(1.75, rd / RD_REF));
  return baseK * mult;
}

function effectiveRoleElo(playerStat, role) {
  const totalGames = (playerStat.wins || 0) + (playerStat.losses || 0);
  const shrunkOverall =
    (totalGames * playerStat.overallElo + OVERALL_TAU * BASE) / (totalGames + OVERALL_TAU);
  const prior = 0.6 * BASE + 0.4 * shrunkOverall;

  const roleGames =
    role === 'spy'
      ? (playerStat.spyWins || 0) + (playerStat.spyLosses || 0)
      : (playerStat.opWins || 0) + (playerStat.opLosses || 0);
  const rawRoleElo = role === 'spy' ? playerStat.spyElo : playerStat.opElo;
  const reliability = roleGames / (roleGames + ROLE_TAU);

  return {
    effElo: reliability * rawRoleElo + (1 - reliability) * prior,
    reliability,
    prior,
    roleGames,
  };
}

/**
 * Aggregates Operatives using 65% Mean + 35% Max effective Operative Elo
 * and computes the exact propagated rating variance sum(c_i^2 * opRD_i^2).
 */
function aggregateOperatives(opStats) {
  const k = opStats.length;
  if (k === 0) {
    return { aggEff: BASE, aggVar: INIT_RD_ROLE * INIT_RD_ROLE, reliabilities: [] };
  }

  const effList = opStats.map((st) => effectiveRoleElo(st, 'op'));
  let maxIdx = 0;
  let sumEff = 0;
  for (let i = 0; i < k; i++) {
    sumEff += effList[i].effElo;
    if (effList[i].effElo > effList[maxIdx].effElo) maxIdx = i;
  }

  const meanEff = sumEff / k;
  const maxEff = effList[maxIdx].effElo;
  const aggEff = OP_MEAN_WEIGHT * meanEff + OP_MAX_WEIGHT * maxEff;

  let aggVar = 0;
  for (let i = 0; i < k; i++) {
    const ci = OP_MEAN_WEIGHT / k + (i === maxIdx ? OP_MAX_WEIGHT : 0);
    const rd = opStats[i].opRD ?? INIT_RD_ROLE;
    aggVar += ci * ci * rd * rd;
  }

  return {
    aggEff,
    aggVar,
    reliabilities: effList.map((e) => e.reliability),
  };
}

function playerFormScore(playerStat) {
  const recent = (playerStat.recentFormDeltas || []).slice(-5);
  if (!recent.length) return 0;
  const sum = recent.reduce((a, b) => a + b, 0);
  // Shrunk Elo pts/game over last 5 games, scaled by 25 into roughly [-1, +1]
  return sum / (recent.length + FORM_TAU) / 25;
}

function playerAssassinRisk(playerStat, globalRate) {
  const games = (playerStat.wins || 0) + (playerStat.losses || 0);
  const assnLosses = (playerStat.assassinSpyLosses || 0) + (playerStat.assassinOpLosses || 0);
  return (assnLosses + ASSASSIN_TAU * globalRate) / (games + ASSASSIN_TAU);
}

function teamAssassinRisk(spyStat, opStats, globalRate) {
  const spyR = playerAssassinRisk(spyStat, globalRate);
  const opR =
    opStats.reduce((s, st) => s + playerAssassinRisk(st, globalRate), 0) /
    Math.max(1, opStats.length);
  return 0.55 * spyR + 0.45 * opR;
}

function teamSpyOpChem(spy, ops, spyOpMap, stats) {
  if (!ops.length) return 0;
  let total = 0;
  ops.forEach((op) => {
    const rec = spyOpMap[`${spy}→${op}`];
    if (rec && rec.games > 0) {
      const raw = rec.wins / rec.games;
      const sSt = stats[spy];
      const oSt = stats[op];
      const sBase = ((sSt?.spyWins || 0) + 1) / ((sSt?.spyWins || 0) + (sSt?.spyLosses || 0) + 2);
      const oBase = ((oSt?.opWins || 0) + 1) / ((oSt?.opWins || 0) + (oSt?.opLosses || 0) + 2);
      const exp = (sBase + oBase) / 2;
      total += ((raw - exp) * rec.games) / (rec.games + 4);
    }
  });
  return total / ops.length;
}

function teamOpPairChem(ops, opPairMap, stats) {
  const k = ops.length;
  if (k < 2) return 0;
  let total = 0;
  let pairs = 0;
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      pairs++;
      const a = ops[i];
      const b = ops[j];
      const rec = opPairMap[`${a}||${b}`];
      if (rec && rec.games > 0) {
        const raw = rec.wins / rec.games;
        const aSt = stats[a];
        const bSt = stats[b];
        const aBase = ((aSt?.opWins || 0) + 1) / ((aSt?.opWins || 0) + (aSt?.opLosses || 0) + 2);
        const bBase = ((bSt?.opWins || 0) + 1) / ((bSt?.opWins || 0) + (bSt?.opLosses || 0) + 2);
        const exp = (aBase + bBase) / 2;
        total += ((raw - exp) * rec.games) / (rec.games + 5);
      }
    }
  }
  return pairs > 0 ? total / pairs : 0;
}

function classifyArchetype(p) {
  if (p.games < 3) {
    return { label: 'Rookie', cls: 'bg-slate-800 text-slate-300 border-slate-600/40' };
  }
  if (p.assassinLosses >= 2 && p.regAssassinPct >= 18) {
    return { label: 'Assassin Magnet', cls: 'assassin-badge' };
  }
  if (p.spyGames >= 2 && p.opGames >= 2 && p.effSpyElo >= 1220 && p.effOpElo >= 1220) {
    return { label: 'Two-Way Elite', cls: 'gold-badge' };
  }
  if (p.spyGames >= 2 && p.effSpyElo >= 1215 && (p.effSpyElo - p.effOpElo >= 12 || p.opGames < 2)) {
    return { label: 'Mastermind', cls: 'bg-purple-500/15 text-purple-300 border-purple-500/35' };
  }
  if (p.opGames >= 2 && p.effOpElo >= 1215 && (p.effOpElo - p.effSpyElo >= 12 || p.spyGames < 2)) {
    return { label: 'Field Ace', cls: 'bg-emeraldOk/15 text-emeraldOk border-emeraldOk/35' };
  }
  if (p.streak >= 3 || p.formDelta5 >= 8) {
    return { label: 'Hot Streak', cls: 'bg-emeraldOk/15 text-emeraldOk border-emeraldOk/35' };
  }
  if (p.games >= 6 && p.overallElo >= 1210) {
    return { label: 'Clutch Veteran', cls: 'bg-blueAgent/15 text-blue-300 border-blueAgent/35' };
  }
  if (p.streak <= -3 || p.formDelta5 <= -8) {
    return { label: 'Ice Cold', cls: 'bg-redAgent/15 text-redAgent border-redAgent/35' };
  }
  if (p.games >= 5 && p.overallElo >= 1190) {
    return { label: 'Steady Hand', cls: 'bg-slate-800 text-slate-200 border-slate-600/40' };
  }
  return { label: 'Wildcard', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/35' };
}

function computeJointExpected(redSpyStat, redOpStats, blueSpyStat, blueOpStats) {
  const rSpy = effectiveRoleElo(redSpyStat, 'spy');
  const bSpy = effectiveRoleElo(blueSpyStat, 'spy');
  const rOps = aggregateOperatives(redOpStats);
  const bOps = aggregateOperatives(blueOpStats);

  const redTeamElo = 0.5 * rSpy.effElo + 0.5 * rOps.aggEff;
  const blueTeamElo = 0.5 * bSpy.effElo + 0.5 * bOps.aggEff;

  const combinedVar =
    0.25 * (redSpyStat.spyRD * redSpyStat.spyRD + blueSpyStat.spyRD * blueSpyStat.spyRD) +
    0.25 * (rOps.aggVar + bOps.aggVar);

  const gScale = 1 / Math.sqrt(1 + (3 * GLICKO_Q * GLICKO_Q * combinedVar) / (Math.PI * Math.PI));
  const expRed = 1 / (1 + Math.pow(10, (gScale * (blueTeamElo - redTeamElo)) / 400));

  return {
    expRed,
    rSpyEff: rSpy.effElo,
    bSpyEff: bSpy.effElo,
    rOpsEff: rOps.aggEff,
    bOpsEff: bOps.aggEff,
    rSpyRD: redSpyStat.spyRD,
    bSpyRD: blueSpyStat.spyRD,
    rOpsVar: rOps.aggVar,
    bOpsVar: bOps.aggVar,
  };
}

function movMultiplier(winType, cardsRemaining) {
  if (winType === 'Opponent Hit Assassin') return 0.8;
  if (winType === 'Accidental Assist') return 0.9;
  const cardsLeft = Math.max(0, Math.min(8, Number(cardsRemaining) || 0));
  return 1 + 0.08 * Math.min(cardsLeft, 5);
}

export const EloEngine = {
  BASE,
  ROLE_TAU,
  effectiveRoleElo,
  aggregateOperatives,
  playerFormScore,
  playerAssassinRisk,
  teamAssassinRisk,
  teamSpyOpChem,
  teamOpPairChem,

  compute(players, matches, getColor) {
    const playerSet = new Set(players);
    matches.forEach((m) => {
      playerSet.add(m.redSpy);
      playerSet.add(m.blueSpy);
      m.redOps.forEach((o) => playerSet.add(o));
      m.blueOps.forEach((o) => playerSet.add(o));
    });
    const allPlayers = Array.from(playerSet);

    const stats = {};
    allPlayers.forEach((name, idx) => {
      stats[name] = {
        name,
        color: getColor(idx),
        overallElo: BASE,
        spyElo: BASE,
        opElo: BASE,
        overallRD: INIT_RD_OVERALL,
        spyRD: INIT_RD_ROLE,
        opRD: INIT_RD_ROLE,
        peakElo: BASE,
        historyOverall: [BASE],
        historySpy: [BASE],
        historyOp: [BASE],
        wins: 0,
        losses: 0,
        spyWins: 0,
        spyLosses: 0,
        opWins: 0,
        opLosses: 0,
        assassinSpyLosses: 0,
        assassinOpLosses: 0,
        recentResults: [],
        recentFormDeltas: [],
        streak: 0,
        matchLog: [],
      };
    });

    const sorted = [...matches].sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return (a.createdAt || 0) - (b.createdAt || 0);
    });

    const matchMeta = {};
    const spyOpMap = {};
    const opPairMap = {};
    const teammateMap = {};
    const rivalMap = {};
    const exactCompMap = {};
    const mlTrainingRows = [];

    let redWins = 0;
    let blueWins = 0;
    let startWins = 0;
    let assassinGames = 0;
    let biggestUpset = null;

    sorted.forEach((m, idx) => {
      const redRoster = [m.redSpy, ...m.redOps];
      const blueRoster = [m.blueSpy, ...m.blueOps];
      const redWon = m.winner === 'Red';

      // Running pre-match global side-level assassin rate (starts at 10% prior)
      const preGlobalAssassinRate = (assassinGames + 1) / (2 * idx + 10);

      const redOpStats = m.redOps.map((p) => stats[p]);
      const blueOpStats = m.blueOps.map((p) => stats[p]);

      const joint = computeJointExpected(
        stats[m.redSpy],
        redOpStats,
        stats[m.blueSpy],
        blueOpStats
      );

      const rosterForm = (roster) =>
        roster.reduce((s, p) => s + playerFormScore(stats[p]), 0) / Math.max(1, roster.length);

      const redRisk = teamAssassinRisk(stats[m.redSpy], redOpStats, preGlobalAssassinRate);
      const blueRisk = teamAssassinRisk(stats[m.blueSpy], blueOpStats, preGlobalAssassinRate);

      mlTrainingRows.push({
        matchId: m.id,
        y: redWon ? 1 : 0,
        spyEloDiff: (joint.rSpyEff - joint.bSpyEff) / 100,
        opEloDiff: (joint.rOpsEff - joint.bOpsEff) / 100,
        spyOpChemDiff:
          teamSpyOpChem(m.redSpy, m.redOps, spyOpMap, stats) -
          teamSpyOpChem(m.blueSpy, m.blueOps, spyOpMap, stats),
        opOpChemDiff:
          teamOpPairChem(m.redOps, opPairMap, stats) -
          teamOpPairChem(m.blueOps, opPairMap, stats),
        formDiff: rosterForm(redRoster) - rosterForm(blueRoster),
        assassinSafetyDiff: (blueRisk - redRisk) * 10,
        startAdv: m.startingTeam === 'Red' ? 1 : -1,
        teamSizeDiff: m.redOps.length - m.blueOps.length,
        spyRDVar: joint.rSpyRD * joint.rSpyRD + joint.bSpyRD * joint.bSpyRD,
        opRDVar: joint.rOpsVar + joint.bOpsVar,
        pureEloProb: joint.expRed,
      });

      if (redWon) redWins++;
      else blueWins++;
      if (m.winner === m.startingTeam) startWins++;
      if (m.winType === 'Opponent Hit Assassin') assassinGames++;

      const cardsLeft = Math.max(0, Math.min(8, Number(m.cardsRemaining) || 0));
      const mov = movMultiplier(m.winType, cardsLeft);
      const actualRed = redWon ? 1 : 0;
      const surpriseRed = actualRed - joint.expRed;

      const applySide = (roster, spy, ops, won, surprise, teamColor) => {
        let sideSum = 0;
        const normFormDelta = K_OVERALL * mov * surprise;

        roster.forEach((p) => {
          const st = stats[p];
          const kOverall = dynamicK(K_OVERALL, st.overallRD);
          const delta = Math.round(kOverall * mov * surprise);
          sideSum += delta;

          st.overallElo += delta;
          st.overallRD = decayRD(st.overallRD, MIN_RD_OVERALL);
          if (st.overallElo > st.peakElo) st.peakElo = st.overallElo;

          if (won) {
            st.wins++;
            st.streak = st.streak >= 0 ? st.streak + 1 : 1;
          } else {
            st.losses++;
            st.streak = st.streak <= 0 ? st.streak - 1 : -1;
          }
          st.recentResults.push(won ? 1 : 0);
          st.recentFormDeltas.push(normFormDelta);
          st.matchLog.push({
            match: m,
            team: teamColor,
            role: p === spy ? 'Spymaster' : 'Operative',
            won,
            delta,
          });
        });

        const spyStat = stats[spy];
        spyStat.spyElo += Math.round(dynamicK(K_SPY, spyStat.spyRD) * mov * surprise);
        spyStat.spyRD = decayRD(spyStat.spyRD, MIN_RD_ROLE);

        ops.forEach((o) => {
          const opStat = stats[o];
          opStat.opElo += Math.round(dynamicK(K_OP, opStat.opRD) * mov * surprise);
          opStat.opRD = decayRD(opStat.opRD, MIN_RD_ROLE);
        });

        if (won) {
          spyStat.spyWins++;
          ops.forEach((o) => stats[o].opWins++);
        } else {
          spyStat.spyLosses++;
          ops.forEach((o) => stats[o].opLosses++);
          if (m.winType === 'Opponent Hit Assassin') {
            spyStat.assassinSpyLosses++;
            ops.forEach((o) => stats[o].assassinOpLosses++);
          }
        }
        return Math.round(sideSum / Math.max(1, roster.length));
      };

      const redDeltaAvg = applySide(redRoster, m.redSpy, m.redOps, redWon, surpriseRed, 'Red');
      const blueDeltaAvg = applySide(blueRoster, m.blueSpy, m.blueOps, !redWon, -surpriseRed, 'Blue');

      matchMeta[m.id] = {
        redDelta: redDeltaAvg,
        blueDelta: blueDeltaAvg,
        movMult: mov,
        expRedJoint: joint.expRed,
      };

      const winnerDelta = redWon ? redDeltaAvg : blueDeltaAvg;
      if (!biggestUpset || winnerDelta > biggestUpset.delta) {
        biggestUpset = { match: m, delta: winnerDelta, winner: m.winner };
      }

      allPlayers.forEach((p) => {
        stats[p].historyOverall.push(stats[p].overallElo);
        stats[p].historySpy.push(stats[p].spyElo);
        stats[p].historyOp.push(stats[p].opElo);
      });

      const trackComp = (spy, ops, won) => {
        const sOps = [...ops].sort();
        const key = `${spy}::${sOps.join('+')}`;
        if (!exactCompMap[key]) exactCompMap[key] = { key, spy, ops: sOps, games: 0, wins: 0, losses: 0, cardsSum: 0 };
        exactCompMap[key].games++;
        if (won) {
          exactCompMap[key].wins++;
          exactCompMap[key].cardsSum += cardsLeft;
        } else {
          exactCompMap[key].losses++;
        }
      };
      trackComp(m.redSpy, m.redOps, redWon);
      trackComp(m.blueSpy, m.blueOps, !redWon);

      const trackSpyOp = (spy, ops, won) => {
        ops.forEach((op) => {
          const k = `${spy}→${op}`;
          if (!spyOpMap[k]) spyOpMap[k] = { spy, op, games: 0, wins: 0, losses: 0 };
          spyOpMap[k].games++;
          if (won) spyOpMap[k].wins++;
          else spyOpMap[k].losses++;
        });
      };
      trackSpyOp(m.redSpy, m.redOps, redWon);
      trackSpyOp(m.blueSpy, m.blueOps, !redWon);

      const trackOpPairs = (ops, won) => {
        for (let i = 0; i < ops.length; i++) {
          for (let j = 0; j < ops.length; j++) {
            if (i === j) continue;
            const k = `${ops[i]}||${ops[j]}`;
            if (!opPairMap[k]) opPairMap[k] = { a: ops[i], b: ops[j], games: 0, wins: 0, losses: 0 };
            opPairMap[k].games++;
            if (won) opPairMap[k].wins++;
            else opPairMap[k].losses++;
          }
        }
      };
      trackOpPairs(m.redOps, redWon);
      trackOpPairs(m.blueOps, !redWon);

      const trackTeammates = (roster, won) => {
        for (let i = 0; i < roster.length; i++) {
          for (let j = 0; j < roster.length; j++) {
            if (i === j) continue;
            const k = `${roster[i]}||${roster[j]}`;
            if (!teammateMap[k]) teammateMap[k] = { a: roster[i], b: roster[j], games: 0, wins: 0, losses: 0 };
            teammateMap[k].games++;
            if (won) teammateMap[k].wins++;
            else teammateMap[k].losses++;
          }
        }
      };
      trackTeammates(redRoster, redWon);
      trackTeammates(blueRoster, !redWon);

      redRoster.forEach((r) => {
        blueRoster.forEach((b) => {
          const k1 = `${r}||${b}`;
          const k2 = `${b}||${r}`;
          if (!rivalMap[k1]) rivalMap[k1] = { a: r, b, games: 0, wins: 0, losses: 0 };
          if (!rivalMap[k2]) rivalMap[k2] = { a: b, b: r, games: 0, wins: 0, losses: 0 };
          rivalMap[k1].games++;
          rivalMap[k2].games++;
          if (redWon) {
            rivalMap[k1].wins++;
            rivalMap[k2].losses++;
          } else {
            rivalMap[k2].wins++;
            rivalMap[k1].losses++;
          }
        });
      });
    });

    const finalGlobalAssassinRate = (assassinGames + 1) / (2 * sorted.length + 10);

    Object.values(stats).forEach((p) => {
      p.games = p.wins + p.losses;
      p.winPct = p.games ? (p.wins / p.games) * 100 : 0;
      p.spyGames = p.spyWins + p.spyLosses;
      p.spyWinPct = p.spyGames ? (p.spyWins / p.spyGames) * 100 : null;
      p.opGames = p.opWins + p.opLosses;
      p.opWinPct = p.opGames ? (p.opWins / p.opGames) * 100 : null;
      p.roleDelta = p.spyWinPct !== null && p.opWinPct !== null ? p.spyWinPct - p.opWinPct : 0;
      p.assassinLosses = p.assassinSpyLosses + p.assassinOpLosses;
      p.assassinPct = p.games ? (p.assassinLosses / p.games) * 100 : 0;
      p.regAssassinPct = playerAssassinRisk(p, finalGlobalAssassinRate) * 100;
      p.formDelta5 = playerFormScore(p) * 25;

      const effSpy = effectiveRoleElo(p, 'spy');
      const effOp = effectiveRoleElo(p, 'op');
      p.effSpyElo = Math.round(effSpy.effElo);
      p.effOpElo = Math.round(effOp.effElo);
      p.spyReliability = Math.round(effSpy.reliability * 100);
      p.opReliability = Math.round(effOp.reliability * 100);
      p.overallRD = Math.round(p.overallRD);
      p.spyRD = Math.round(p.spyRD);
      p.opRD = Math.round(p.opRD);

      p.archetype = classifyArchetype(p);
    });

    const spyOpPairs = Object.values(spyOpMap)
      .map((pair) => {
        const winPct = (pair.wins / pair.games) * 100;
        const sBase = stats[pair.spy]?.spyWinPct ?? 50;
        const oBase = stats[pair.op]?.opWinPct ?? 50;
        const baseline = (sBase + oBase) / 2;
        return { ...pair, winPct, baseline, synergyLift: winPct - baseline };
      })
      .sort((a, b) => b.synergyLift - a.synergyLift || b.games - a.games);

    const exactComps = Object.values(exactCompMap)
      .map((c) => {
        const winPct = (c.wins / c.games) * 100;
        const sBase = stats[c.spy]?.spyWinPct ?? 50;
        const oBase = c.ops.reduce((s, o) => s + (stats[o]?.opWinPct ?? 50), 0) / Math.max(1, c.ops.length);
        const baseline = (sBase + oBase) / 2;
        return {
          ...c,
          winPct,
          avgCardsLeft: c.wins > 0 ? c.cardsSum / c.wins : 0,
          synergyLift: winPct - baseline,
        };
      })
      .sort((a, b) => b.winPct - a.winPct || b.games - a.games);

    const sessions = Array.from(new Set(sorted.map((m) => m.session || 'Unassigned')));

    return {
      allPlayers,
      stats,
      sortedMatches: sorted,
      matchMeta,
      spyOpMap,
      spyOpPairs,
      opPairMap,
      teammateMap,
      rivalMap,
      exactComps,
      mlTrainingRows,
      sessions,
      summary: {
        total: sorted.length,
        redWins,
        blueWins,
        startWins,
        assassinGames,
        globalAssassinRate: finalGlobalAssassinRate,
        biggestUpset,
      },
    };
  },
};
