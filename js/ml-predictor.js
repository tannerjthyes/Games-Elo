import { EloEngine } from './elo-engine.js';

const FEATURE_NAMES = [
  'Eff. Spymaster Elo',
  'Op Elo (Mean+Max)',
  'Spy→Op Chemistry',
  'Op↔Op Chemistry',
  'Starting Team (9w)',
  'Opp-Adjusted Form',
  'Assassin Safety',
  'Team Size Edge',
];

const NUM_FEATURES = FEATURE_NAMES.length;
// MAP prior: calibrated Joint Role Elo at 0 games; speculative signals default neutral
const PRIOR_W = [0.45, 0.4, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0];
const LAMBDA_GRID = [0.5, 1.0, 2.0, 4.0, 8.0];

const sigmoid = (z) => 1 / (1 + Math.exp(-Math.max(-18, Math.min(18, z))));

function computeGates(rows) {
  const n = rows.length;
  let repSpyOp = 0;
  let repOpOp = 0;
  let assassinGames = 0;
  let unevenGames = 0;
  for (let i = 0; i < n; i++) {
    const r = rows[i];
    if (r.hasSpyOpPair) repSpyOp++;
    if (r.hasOpOpPair) repOpOp++;
    if (r.isAssassin) assassinGames++;
    if (r.isUneven) unevenGames++;
  }
  return [
    1.0,                            // 0: Eff. Spymaster Elo
    1.0,                            // 1: Op Elo (Mean+Max)
    Math.min(1, repSpyOp / 10),     // 2: Spy->Op Chemistry
    Math.min(1, repOpOp / 10),      // 3: Op<->Op Chemistry
    Math.min(1, n / 12),            // 4: Starting Team (9w)
    Math.min(1, n / 14),            // 5: Opponent-Adjusted Form
    Math.min(1, assassinGames / 4), // 6: Assassin Safety
    Math.min(1, unevenGames / 4),   // 7: Team Size Edge
  ];
}

function projectWeights(w) {
  // Non-negative guardrails on skill, chemistry, form, and Assassin safety
  w[0] = Math.max(0.05, w[0]);
  w[1] = Math.max(0.05, w[1]);
  w[2] = Math.max(0.0, w[2]);
  w[3] = Math.max(0.0, w[3]);
  // w[4] Starting Team (9w) is unconstrained
  w[5] = Math.max(0.0, w[5]);
  w[6] = Math.max(0.0, w[6]);
  // w[7] Team Size Edge is unconstrained (extra voice can help or hurt)
}

function rowToFeatures(r, gates) {
  return [
    r.spyEloDiff * gates[0],
    r.opEloDiff * gates[1],
    r.spyOpChemDiff * gates[2],
    r.opOpChemDiff * gates[3],
    r.startAdv * gates[4],
    r.formDiff * gates[5],
    r.assassinSafetyDiff * gates[6],
    r.teamSizeDiff * gates[7],
  ];
}

function fitSymmetricLogistic(rows, lambda, gates, epochs = 260, initW = null) {
  // Zero intercept (b0 = 0) guarantees exact Red/Blue color symmetry
  const w = initW ? [...initW] : [...PRIOR_W];
  const n = rows.length;
  if (n === 0) return w;

  const lr = 0.14;
  for (let ep = 0; ep < epochs; ep++) {
    const g = new Array(NUM_FEATURES).fill(0);
    for (let i = 0; i < n; i++) {
      const r = rows[i];
      const x = rowToFeatures(r, gates);
      let z = 0;
      for (let j = 0; j < NUM_FEATURES; j++) z += w[j] * x[j];
      const err = sigmoid(z) - r.y;
      for (let j = 0; j < NUM_FEATURES; j++) g[j] += err * x[j];
    }
    for (let j = 0; j < NUM_FEATURES; j++) {
      const mapPenalty = (lambda * (w[j] - PRIOR_W[j])) / Math.max(4, n);
      w[j] -= lr * (g[j] / n + mapPenalty);
    }
    projectWeights(w);
  }
  return w;
}

function computeLineupVariance(w, spyRDVar, opRDVar) {
  const spyStdTerm = (w[0] / 100) * (w[0] / 100) * spyRDVar;
  const opStdTerm = (w[1] / 100) * (w[1] / 100) * opRDVar;
  return spyStdTerm + opStdTerm;
}

function attenuateLogOdds(z, lineupVar) {
  const kappa = 1 / Math.sqrt(1 + (Math.PI / 8) * lineupVar);
  return { zAdj: z * kappa, kappa };
}

function evaluateWalkForward(rows, lambda) {
  const n = rows.length;
  const evalStart = Math.max(4, Math.min(8, Math.floor(n * 0.25)));
  if (n <= evalStart) {
    return {
      evalCount: 0,
      accuracy: null,
      brier: null,
      logLoss: null,
      elo: { accuracy: null, brier: null, logLoss: null },
    };
  }

  let correct = 0;
  let brier = 0;
  let logLoss = 0;
  let eloCorrect = 0;
  let eloBrier = 0;
  let eloLogLoss = 0;
  let evalCount = 0;

  let warmW = [...PRIOR_W];

  for (let t = evalStart; t < n; t++) {
    const trainSlice = rows.slice(0, t);
    const sliceGates = computeGates(trainSlice);
    warmW = fitSymmetricLogistic(trainSlice, lambda, sliceGates, t === evalStart ? 180 : 45, warmW);

    const row = rows[t];
    const x = rowToFeatures(row, sliceGates);
    let z = 0;
    for (let j = 0; j < NUM_FEATURES; j++) z += warmW[j] * x[j];

    const lineupVar = computeLineupVariance(warmW, row.spyRDVar, row.opRDVar);
    const { zAdj } = attenuateLogOdds(z, lineupVar);
    const p = Math.max(0.001, Math.min(0.999, sigmoid(zAdj)));

    if ((p >= 0.5 ? 1 : 0) === row.y) correct++;
    brier += Math.pow(p - row.y, 2);
    logLoss += -(row.y * Math.log(p) + (1 - row.y) * Math.log(1 - p));

    const pe = Math.max(0.001, Math.min(0.999, row.pureEloProb));
    if ((pe >= 0.5 ? 1 : 0) === row.y) eloCorrect++;
    eloBrier += Math.pow(pe - row.y, 2);
    eloLogLoss += -(row.y * Math.log(pe) + (1 - row.y) * Math.log(1 - pe));

    evalCount++;
  }

  return {
    evalCount,
    accuracy: (correct / evalCount) * 100,
    brier: brier / evalCount,
    logLoss: logLoss / evalCount,
    elo: {
      accuracy: (eloCorrect / evalCount) * 100,
      brier: eloBrier / evalCount,
      logLoss: eloLogLoss / evalCount,
    },
  };
}

export const MLPredictor = {
  train(engineData) {
    const rows = engineData.mlTrainingRows;
    const n = rows.length;
    const gates = computeGates(rows);

    let bestLambda = 2.0;
    let bestEval = evaluateWalkForward(rows, bestLambda);

    if (n >= 8) {
      let lowestLL = Infinity;
      for (const cand of LAMBDA_GRID) {
        const res = evaluateWalkForward(rows, cand);
        if (res.evalCount > 0 && res.logLoss < lowestLL) {
          lowestLL = res.logLoss;
          bestLambda = cand;
          bestEval = res;
        }
      }
    }

    const weights = fitSymmetricLogistic(rows, bestLambda, gates, 320);

    // Bootstrap ensemble (40 resamples) for model weight variance
    const bootstrapWeights = [];
    if (n >= 6) {
      let seed = 42 + n * 17;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
      };
      for (let b = 0; b < 40; b++) {
        const sample = [];
        for (let i = 0; i < n; i++) sample.push(rows[Math.floor(rand() * n)]);
        bootstrapWeights.push(fitSymmetricLogistic(sample, bestLambda, gates, 180, weights));
      }
    }

    const phase = n < 10 ? 'Calibrating' : n < 25 ? 'Emerging' : 'Trained';
    const effectiveWeights = weights.map((w, j) => w * gates[j]);
    const activeSignals = gates.filter((g) => g >= 0.25).length;

    function predict(redSpy, redOps, blueSpy, blueOps, startingTeam = 'Red') {
      const st = engineData.stats;
      const spyOpMap = engineData.spyOpMap;
      const opOpMap = engineData.opOpMap;
      const groupAssRate = engineData.groupAssassinRate ?? 0.083;

      const defaultStat = {
        overallElo: EloEngine.BASE,
        spyElo: EloEngine.BASE,
        opElo: EloEngine.BASE,
        wins: 0,
        losses: 0,
        spyWins: 0,
        spyLosses: 0,
        opWins: 0,
        opLosses: 0,
        assassinSpyLosses: 0,
        assassinOpLosses: 0,
        spyRD: 160,
        opRD: 160,
        recentDeltas: [],
      };

      const rSpySt = st[redSpy] || defaultStat;
      const bSpySt = st[blueSpy] || defaultStat;
      const rOpSts = redOps.map((p) => st[p] || defaultStat);
      const bOpSts = blueOps.map((p) => st[p] || defaultStat);

      const rSpyEff = EloEngine.effectiveRoleElo(rSpySt, 'spy');
      const bSpyEff = EloEngine.effectiveRoleElo(bSpySt, 'spy');
      const rOpsAgg = EloEngine.aggregateOps(rOpSts);
      const bOpsAgg = EloEngine.aggregateOps(bOpSts);

      const getSpyOpChem = (spy, ops) => {
        if (!ops.length) return 0;
        let sum = 0;
        ops.forEach((op) => {
          const rec = spyOpMap[`${spy}→${op}`];
          if (rec && rec.games > 0) {
            const raw = rec.wins / rec.games;
            const sBase = (st[spy]?.spyWinPct ?? 50) / 100;
            const oBase = (st[op]?.opWinPct ?? 50) / 100;
            const exp = (sBase + oBase) / 2;
            sum += ((raw - exp) * rec.games) / (rec.games + 4);
          }
        });
        return sum / ops.length;
      };

      const getOpOpChem = (ops) => {
        if (ops.length < 2) return 0;
        let sum = 0;
        let pairs = 0;
        for (let i = 0; i < ops.length; i++) {
          for (let j = i + 1; j < ops.length; j++) {
            pairs++;
            const a = ops[i];
            const b = ops[j];
            const rec = opOpMap[`${a}||${b}`];
            if (rec && rec.games > 0) {
              const raw = rec.wins / rec.games;
              const aBase = (st[a]?.opWinPct ?? 50) / 100;
              const bBase = (st[b]?.opWinPct ?? 50) / 100;
              const exp = (aBase + bBase) / 2;
              sum += ((raw - exp) * rec.games) / (rec.games + 5);
            }
          }
        }
        return pairs ? sum / pairs : 0;
      };

      const getTeamForm = (roster) =>
        roster.reduce((s, p) => s + EloEngine.shrunkAdjForm(st[p] || defaultStat), 0) /
        Math.max(1, roster.length);

      const getTeamAssassinRisk = (spySt, opSts) => {
        const spyRisk = EloEngine.ebAssassinRisk(spySt, groupAssRate);
        const opRisk =
          opSts.reduce((s, o) => s + EloEngine.ebAssassinRisk(o, groupAssRate), 0) /
          Math.max(1, opSts.length);
        return 0.5 * spyRisk + 0.5 * opRisk;
      };

      const rAssRisk = getTeamAssassinRisk(rSpySt, rOpSts);
      const bAssRisk = getTeamAssassinRisk(bSpySt, bOpSts);

      const rawX = [
        (rSpyEff.effElo - bSpyEff.effElo) / 100,
        (rOpsAgg.agg - bOpsAgg.agg) / 100,
        getSpyOpChem(redSpy, redOps) - getSpyOpChem(blueSpy, blueOps),
        getOpOpChem(redOps) - getOpOpChem(blueOps),
        startingTeam === 'Red' ? 1 : -1,
        getTeamForm([redSpy, ...redOps]) - getTeamForm([blueSpy, ...blueOps]),
        (bAssRisk - rAssRisk) * 5,
        redOps.length - blueOps.length,
      ];

      const x = rawX.map((v, j) => v * gates[j]);

      let rawZ = 0;
      for (let j = 0; j < NUM_FEATURES; j++) rawZ += weights[j] * x[j];

      const spyRDVar = rSpySt.spyRD * rSpySt.spyRD + bSpySt.spyRD * bSpySt.spyRD;
      const opRDVar = rOpsAgg.variance + bOpsAgg.variance;

      const lineupVar = computeLineupVariance(weights, spyRDVar, opRDVar);
      const { zAdj, kappa } = attenuateLogOdds(rawZ, lineupVar);
      const redProb = sigmoid(zAdj);

      let modelVar = 0.08;
      if (bootstrapWeights.length > 0) {
        const zVals = bootstrapWeights.map((bw) => {
          let bz = 0;
          for (let j = 0; j < NUM_FEATURES; j++) bz += bw[j] * x[j];
          return bz * kappa;
        });
        const meanZ = zVals.reduce((a, b) => a + b, 0) / zVals.length;
        modelVar = zVals.reduce((s, v) => s + (v - meanZ) * (v - meanZ), 0) / zVals.length;
      }

      const totalStdZ = Math.sqrt(modelVar + 0.5 * lineupVar);
      const ciLow = sigmoid(zAdj - 1.96 * totalStdZ);
      const ciHigh = sigmoid(zAdj + 1.96 * totalStdZ);
      const ciHalf = Math.max(0.015, (ciHigh - ciLow) / 2);

      const allRel = [
        rSpyEff.reliability,
        bSpyEff.reliability,
        ...rOpsAgg.reliabilities,
        ...bOpsAgg.reliabilities,
      ];
      const lineupConfidence = Math.round((allRel.reduce((a, b) => a + b, 0) / allRel.length) * 100);

      return {
        redProb,
        blueProb: 1 - redProb,
        ciLow,
        ciHigh,
        ciHalf,
        kappa,
        lineupConfidence,
        contributions: FEATURE_NAMES.map((name, j) => ({
          name,
          val: weights[j] * x[j] * kappa,
          gate: gates[j],
        })),
      };
    }

    return {
      sampleSize: n,
      evalCount: bestEval.evalCount,
      bestLambda,
      phase,
      gates,
      activeSignals,
      totalSignals: NUM_FEATURES,
      accuracy: bestEval.accuracy,
      brier: bestEval.brier,
      logLoss: bestEval.logLoss,
      eloBaseline: bestEval.elo,
      weights: effectiveWeights,
      featureNames: FEATURE_NAMES,
      predict,
    };
  },
};
