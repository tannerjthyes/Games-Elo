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
        red
