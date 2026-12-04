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
const ASSASSIN_TAU = 10;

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
  const totalGames = playerStat.wins + playerStat.losses;
  const shrunkOverall =
    (totalGames * playerStat.overallElo + OVERALL_TAU * BASE) / (totalGames + OVERALL_TAU);
  const prior = 0.6 * BASE + 0.4 * shrunkOverall;

  const roleGames =
    role === 'spy'
      ? playerStat.spyWins + playerStat.spyLosses
      : playerStat.opWins + playerStat.opLosses;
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
 * Blends 65% Mean + 35% Max Effective Operative Elo for multi-operative teams
 * and propagates exact weighted RD^2 variance.
 */
function aggregateOps(opStats) {
  if (!opStats.length) {
    return { agg: BASE, mean: BASE, max: BASE, variance: INIT_RD_ROLE * INIT_RD_ROLE, reliabilities: [] };
  }
  const details = opStats.map((st) => effectiveRoleElo(st, 'op'));
  const effs = details.map((d) => d.effElo);
  const k = effs.length;
  const mean = effs.reduce((a, b) => a + b, 0) / k;

  let maxIdx = 0;
  for (let i = 1; i < k; i++) {
    if (effs[i] > effs[maxIdx]) maxIdx = i;
  }
  const max = effs[maxIdx];
  const agg = k > 1 ? 0.65 * mean + 0.35 * max : mean;

  const variance = opStats.reduce((sum, st, i) => {
    const wi = k > 1 ? 0.65 / k + (i === maxIdx ? 0.35 : 0) : 1;
    return sum + wi * wi * st.opRD * st.opRD;
  }, 0);

  return {
    agg,
    mean,
    max,
    variance,
    reliabilities: details.map((d) => d.reliability),
  };
}

function computeJointExpected(redSpyStat, redOpStats, blueSpyStat, blueOpStats) {
  const rSpy = effectiveRoleElo(redSpyStat, 'spy');
  const bSpy = effectiveRoleElo(blueSpyStat, 'spy');
  const rOps = aggregateOps(redOpStats);
  const bOps = aggregateOps(blueOpStats);

  const redTeamElo = 0.5 * rSpy.effElo + 0.5 * rOps.agg;
  const blueTeamElo = 0.5 * bSpy.effElo + 0.5 * bOps.agg;

  const combinedVar =
    0.25 * (redSpyStat.spyRD * redSpyStat.spyRD + blueSpyStat.spyRD * blueSpyStat.spyRD) +
    0.25 * (rOps.variance + bOps.variance);

  const gScale = 1 / Math.sqrt(1 + (3 * GLICKO_Q * GLICKO_Q * combinedVar) / (Math.PI * Math.PI));
  const expRed = 1 / (1 + Math.pow(10, (gScale * (blueTeamElo - redTeamElo)) / 400));

  return {
    expRed,
    rSpyEff: rSpy.effElo,
    bSpyEff: bSpy.effElo,
    rOpsEff: rOps.agg,
    bOpsEff: bOps.agg,
    rSpyRD: redSpyStat.spyRD,
    bSpyRD: blueSpyStat.spyRD,
    rOpsVar: rOps.variance,
    bOpsVar: bOps.variance,
  };
}

function movMultiplier(winType, cardsRemaining) {
  if (winType === 'Opponent Hit Assassin') return 0.8;
  if (winType === 'Accidental Assist') return 0.9;
  const cardsLeft = Math.max(0, Math.min(8, Number(cardsRemaining) || 0));
  return 1 + 0.08 * Math.min(cardsLeft, 5);
}

function ebAssassinRisk(playerStat, groupRate) {
  const games = playerStat.wins + playerStat.losses;
  const assLosses = playerStat.assassinSpyLosses + playerStat.assassinOpLosses;
  return (assLosses + ASSASSIN_TAU * groupRate) / (games + ASSASSIN_TAU);
}

function shrunkAdjForm(playerStat) {
  const r = (playerStat.recentDeltas || []).slice(-5);
  if (!r.length) return 0;
  const sum = r.reduce((a, b) => a + b, 0);
  // Average Elo gain per game over last 5, shrunk toward 0 (tau=3) and scaled by /20
  return sum / (r.length + 3) / 20;
}

export const EloEngine = {
  BASE,
  ROLE_TAU,
  ASSASSIN_TAU,
  effectiveRoleElo,
  aggregateOps,
  ebAssassinRisk,
  shrunkAdjForm,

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
        recentDeltas: [],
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
    const opOpMap = {};
    const teammateMap = {};
    const rivalMap = {};
    const exactCompMap = {};
    const mlTrainingRows = [];

    let redWins = 0;
    let blueWins = 0;
    let startWins = 0;
    let assassinGames = 0;
    let totalTeamSides = 0;
    let biggestUpset = null;

    sorted.forEach((m) => {
      const redRoster = [m.redSpy, ...m.redOps];
      const blueRoster = [m.blueSpy, ...m.blueOps];
      const redWon = m.winner === 'Red';
      const isAssassin = m.winType === 'Opponent Hit Assassin';

      // Running group Assassin side-loss rate BEFORE this match (leak-free)
      const preGroupAssassinRate = (assassinGames + 1) / (totalTeamSides + 12);

      const joint = computeJointExpected(
        stats[m.redSpy],
        m.redOps.map((p) => stats[p]),
        stats[m.blueSpy],
        m.blueOps.map((p) => stats[p])
      );

      const getPreSpyOpChem = (spy, ops) => {
        if (!ops.length) return { lift: 0, hasRepeat: false };
        let total = 0;
        let hasRepeat = false;
        ops.forEach((op) => {
          const rec = spyOpMap[`${spy}→${op}`];
          if (rec && rec.games > 0) {
            hasRepeat = true;
            const raw = rec.wins / rec.games;
            const sBase = (stats[spy].spyWins + 1) / (stats[spy].spyWins + stats[spy].spyLosses + 2);
            const oBase = (stats[op].opWins + 1) / (stats[op].opWins + stats[op].opLosses + 2);
            const exp = (sBase + oBase) / 2;
            total += ((raw - exp) * rec.games) / (rec.games + 4);
          }
        });
        return { lift: total / ops.length, hasRepeat };
      };

      const getPreOpOpChem = (ops) => {
        if (ops.length < 2) return { lift: 0, hasRepeat: false };
        let total = 0;
        let pairs = 0;
        let hasRepeat = false;
        for (let i = 0; i < ops.length; i++) {
          for (let j = i + 1; j < ops.length; j++) {
            pairs++;
            const a = ops[i];
            const b = ops[j];
            const rec = opOpMap[`${a}||${b}`];
            if (rec && rec.games > 0) {
              hasRepeat = true;
              const raw = rec.wins / rec.games;
              const aBase = (stats[a].opWins + 1) / (stats[a].opWins + stats[a].opLosses + 2);
              const bBase = (stats[b].opWins + 1) / (stats[b].opWins + stats[b].opLosses + 2);
              const exp = (aBase + bBase) / 2;
              total += ((raw - exp) * rec.games) / (rec.games + 5);
            }
          }
        }
        return { lift: pairs ? total / pairs : 0, hasRepeat };
      };

      const getPreTeamForm = (roster) =>
        roster.reduce((s, p) => s + shrunkAdjForm(stats[p]), 0) / Math.max(1, roster.length);

      const getPreTeamAssassinRisk = (spy, ops) => {
        const spyRisk = ebAssassinRisk(stats[spy], preGroupAssassinRate);
        const opRisk =
          ops.reduce((s, op) => s + ebAssassinRisk(stats[op], preGroupAssassinRate), 0) /
          Math.max(1, ops.length);
        return 0.5 * spyRisk + 0.5 * opRisk;
      };

      const rSpyChem = getPreSpyOpChem(m.redSpy, m.redOps);
      const bSpyChem = getPreSpyOpChem(m.blueSpy, m.blueOps);
      const rOpChem = getPreOpOpChem(m.redOps);
      const bOpChem = getPreOpOpChem(m.blueOps);

      const rAssRisk = getPreTeamAssassinRisk(m.redSpy, m.redOps);
      const bAssRisk = getPreTeamAssassinRisk(m.blueSpy, m.blueOps);

      mlTrainingRows.push({
        matchId: m.id,
        y: redWon ? 1 : 0,
        spyEloDiff: (joint.rSpyEff - joint.bSpyEff) / 100,
        opEloDiff: (joint.rOpsEff - joint.bOpsEff) / 100,
        spyOpChemDiff: rSpyChem.lift - bSpyChem.lift,
        opOpChemDiff: rOpChem.lift - bOpChem.lift,
        startAdv: m.startingTeam === 'Red' ? 1 : -1,
        formDiff: getPreTeamForm(redRoster) - getPreTeamForm(blueRoster),
        // Positive = Red is safer (lower regularized Assassin blunder rate than Blue)
        assassinSafetyDiff: (bAssRisk - rAssRisk) * 5,
        teamSizeDiff: m.redOps.length - m.blueOps.length,
        // Metadata for leak-free chronological gate calculation
        hasSpyOpPair: rSpyChem.hasRepeat || bSpyChem.hasRepeat,
        hasOpOpPair: rOpChem.hasRepeat || bOpChem.hasRepeat,
        isAssassin,
        isUneven: m.redOps.length !== m.blueOps.length,
        spyRDVar: joint.rSpyRD * joint.rSpyRD + joint.bSpyRD * joint.bSpyRD,
        opRDVar: joint.rOpsVar + joint.bOpsVar,
        pureEloProb: joint.expRed,
      });

      if (redWon) redWins++;
      else blueWins++;
      if (m.winner === m.startingTeam) startWins++;
      if (isAssassin) assassinGames++;
      totalTeamSides += 2;

      const cardsLeft = Math.max(0, Math.min(8, Number(m.cardsRemaining) || 0));
      const mov = movMultiplier(m.winType, cardsLeft);
      const actualRed = redWon ? 1 : 0;
      const surpriseRed = actualRed - joint.expRed;

      const applySide = (roster, spy, ops, won, surprise, teamColor) => {
        let sideSum = 0;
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
          st.recentDeltas.push(delta);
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
          if (isAssassin) {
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

      // Track Operative <-> Operative chemistry (symmetric directed keys for O(1) lookup)
      const trackOpOp = (ops, won) => {
        for (let i = 0; i < ops.length; i++) {
          for (let j = 0; j < ops.length; j++) {
            if (i === j) continue;
            const k = `${ops[i]}||${ops[j]}`;
            if (!opOpMap[k]) opOpMap[k] = { a: ops[i], b: ops[j], games: 0, wins: 0, losses: 0 };
            opOpMap[k].games++;
            if (won) opOpMap[k].wins++;
            else opOpMap[k].losses++;
          }
        }
      };
      trackOpOp(m.redOps, redWon);
      trackOpOp(m.blueOps, !redWon);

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

    const groupAssassinRate = (assassinGames + 1) / (totalTeamSides + 12);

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
      p.ebAssassinRisk = ebAssassinRisk(p, groupAssassinRate) * 100;

      const last5 = p.recentDeltas.slice(-5);
      p.recentAvgDelta = last5.length ? last5.reduce((a, b) => a + b, 0) / last5.length : 0;

      const effSpy = effectiveRoleElo(p, 'spy');
      const effOp = effectiveRoleElo(p, 'op');
      p.effSpyElo = Math.round(effSpy.effElo);
      p.effOpElo = Math.round(effOp.effElo);
      p.spyReliability = Math.round(effSpy.reliability * 100);
      p.opReliability = Math.round(effOp.reliability * 100);
      p.overallRD = Math.round(p.overallRD);
      p.spyRD = Math.round(p.spyRD);
      p.opRD = Math.round(p.opRD);

      if (p.games < 3) {
        p.archetype = { label: 'Rookie', cls: 'bg-slate-800 text-slate-300 border-slate-600/40' };
      } else if (p.assassinPct >= 22) {
        p.archetype = { label: 'Assassin Magnet', cls: 'assassin-badge' };
      } else if (p.spyWinPct !== null && p.opWinPct !== null && p.spyWinPct >= 58 && p.opWinPct >= 58) {
        p.archetype = { label: 'Two-Way Elite', cls: 'gold-badge' };
      } else if (p.spyWinPct !== null && p.roleDelta >= 15 && p.spyWinPct >= 55) {
        p.archetype = { label: 'Mastermind', cls: 'bg-purple-500/15 text-purple-300 border-purple-500/35' };
      } else if (p.opWinPct !== null && p.roleDelta <= -15 && p.opWinPct >= 55) {
        p.archetype = { label: 'Field Ace', cls: 'bg-emeraldOk/15 text-emeraldOk border-emeraldOk/35' };
      } else if (p.winPct >= 52) {
        p.archetype = { label: 'Clutch Veteran', cls: 'bg-blueAgent/15 text-blue-300 border-blueAgent/35' };
      } else {
        p.archetype = { label: 'Wildcard', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/35' };
      }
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
      opOpMap,
      spyOpPairs,
      teammateMap,
      rivalMap,
      exactComps,
      mlTrainingRows,
      sessions,
      groupAssassinRate,
      summary: {
        total: sorted.length,
        redWins,
        blueWins,
        startWins,
        assassinGames,
        biggestUpset,
      },
    };
  },
};
