import { EloEngine } from './elo-engine.js';

const FEATURE_NAMES = [
  'Eff. Spymaster Elo',
  'Eff. Operative (65/35)',
  'Spy → Op Chemistry',
  'Op ↔ Op Chemistry',
  'Opp-Adjusted Form',
  'Assassin Safety Edge',
  'Starting Team (9w)',
  'Team Size Edge',
];

const NUM_FEATURES = FEATURE_NAMES.length;

// MAP prior: calibrated Joint Role Elo at 0 games; neutral on secondary features
const PRIOR_W = [0.45, 0.4, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0];
const LAMBDA_GRID = [0.5, 1.0, 2.0, 4.0, 8.0];

// Indices gated by Tier-2 sample maturity (0% at <=8 games, 100% at >=24 games)
const GATED_INDICES = new Set([2, 3, 4, 5, 7]);

const sigmoid = (z) => 1 / (1 + Math.exp(-Math.max(-18, Math.min(18, z))));

function tier2Gate(sampleSize) {
  return Math.max(0, Math.min(1, (sampleSize - 8) / 16));
}

function projectWeights(w) {
  // Core skill, chemistry, form, and assassin safety cannot invert negative on noisy small samples.
  // Starting Team (6) and Team Size Edge (7) remain unconstrained so the group's true direction is learned.
  w[0] = Math.max(0.05, w[0]);
  w[1] = Math.max(0.05, w[1]);
  w[2] = Math.max(0.0, w[2]);
  w[3] = Math.max(0.0, w[3]);
  w[4] = Math.max(0.0, w[4]);
  w[5] = Math.max(0.0, w[5]);
}

function rowToFeatures(r, gate) {
  return [
    r.spyEloDiff,
    r.opEloDiff,
    r.spyOpChemDiff * gate,
    r.opOpChemDiff * gate,
    r.formDiff * gate,
    r.assassinSafetyDiff * gate,
    r.startAdv,
    r.teamSizeDiff * gate,
  ];
}

function fitSymmetricLogistic(rows, lambda, gate, epochs = 260, initW = null) {
  // Zero intercept (b0 = 0) guarantees exact Red/Blue symmetry
  const w = initW ? [...initW] : [...PRIOR_W];
  const n = rows.length;
  if (n === 0) return w;

  const lr = 0.14;
  for (let ep = 0; ep < epochs; ep++) {
    const g = new Array(NUM_FEATURES).fill(0);
    for (let i = 0; i < n; i++) {
      const r = rows[i];
      const x = rowToFeatures(r, gate);
      let z = 0;
      for (let j = 0; j < NUM_FEATURES; j++) z += w[j] * x[j];
      const err = sigmoid(z) - r.y;
      for (let j = 0; j < NUM_FEATURES; j++) g[j] += err * x[j];
    }
    for (let j = 0; j < NUM_FEATURES; j++) {
      // Stronger regularization on secondary features than core Elo to prevent overfitting
      const featLambda = GATED_INDICES.has(j) ? lambda * 1.35 : lambda;
      const mapPenalty = (featLambda * (w[j] - PRIOR_W[j])) / Math.max(4, n);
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
  // MacKay logistic-normal probit attenuation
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
    const stepGate = tier2Gate(t);
    const trainSlice = rows.slice(0, t);
    warmW = fitSymmetricLogistic(trainSlice, lambda, stepGate, t === evalStart ? 180 : 45, warmW);

    const row = rows[t];
    const x = rowToFeatures(row, stepGate);
    let z = 0;
    for (let j = 0; j < NUM_FEATURES; j++) z += warmW[j] * x[j];

    const lineupVar = computeLineupVariance(warmW, row.spyRDVar, row.opRDVar);
    const { zAdj } = attenuateLogOdds(z, lineupVar);
    const p = Math.max(0.001, Math.min(0.999, sigmoid(zAdj)));

    if ((p >= 0.5 ? 1 : 0) === row.y) correct++;
    brier += Math.pow(p - row.y, 2);
    logLoss += -(row.y * Math.log(p) + (1 - row.y) * Math.log(1 - p));

    // Apples-to-apples Pure Joint-Elo Baseline on identical out-of-sample slice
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
    const currentGate = tier2Gate(n);

    // Auto-tune regularization lambda via chronological walk-forward Log-Loss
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

    const weights = fitSymmetricLogistic(rows, bestLambda, currentGate, 320);

    // Bootstrap resampling (40 resamples) for model weight uncertainty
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
        bootstrapWeights.push(fitSymmetricLogistic(sample, bestLambda, currentGate, 180, weights));
      }
    }

    const phase = n < 10 ? 'Calibrating' : n < 25 ? 'Emerging' : 'Trained';
    const globalAssassinRate = engineData.summary.globalAssassinRate ?? 0.1;

    function predict(redSpy, redOps, blueSpy, blueOps, startingTeam = 'Red') {
      const st = engineData.stats;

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
        recentFormDeltas: [],
      };

      const rSpySt = st[redSpy] || defaultStat;
      const bSpySt = st[blueSpy] || defaultStat;
      const rOpSts = redOps.map((p) => st[p] || defaultStat);
      const bOpSts = blueOps.map((p) => st[p] || defaultStat);

      const rSpyEff = EloEngine.effectiveRoleElo(rSpySt, 'spy');
      const bSpyEff = EloEngine.effectiveRoleElo(bSpySt, 'spy');
      const rOpAgg = EloEngine.aggregateOperatives(rOpSts);
      const bOpAgg = EloEngine.aggregateOperatives(bOpSts);

      const rosterForm = (roster) =>
        roster.reduce((s, p) => s + EloEngine.playerFormScore(st[p] || defaultStat), 0) /
        Math.max(1, roster.length);

      const rRisk = EloEngine.teamAssassinRisk(rSpySt, rOpSts, globalAssassinRate);
      const bRisk = EloEngine.teamAssassinRisk(bSpySt, bOpSts, globalAssassinRate);

      const x = [
        (rSpyEff.effElo - bSpyEff.effElo) / 100,
        (rOpAgg.aggEff - bOpAgg.aggEff) / 100,
        (EloEngine.teamSpyOpChem(redSpy, redOps, engineData.spyOpMap, st) -
          EloEngine.teamSpyOpChem(blueSpy, blueOps, engineData.spyOpMap, st)) *
          currentGate,
        (EloEngine.teamOpPairChem(redOps, engineData.opPairMap, st) -
          EloEngine.teamOpPairChem(blueOps, engineData.opPairMap, st)) *
          currentGate,
        (rosterForm([redSpy, ...redOps]) - rosterForm([blueSpy, ...blueOps])) * currentGate,
        (bRisk - rRisk) * 10 * currentGate,
        startingTeam === 'Red' ? 1 : -1,
        (redOps.length - blueOps.length) * currentGate,
      ];

      let rawZ = 0;
      for (let j = 0; j < NUM_FEATURES; j++) rawZ += weights[j] * x[j];

      // Propagate Spymaster + 65/35 Mean+Max Operative RD variance
      const spyRDVar = rSpySt.spyRD * rSpySt.spyRD + bSpySt.spyRD * bSpySt.spyRD;
      const opRDVar = rOpAgg.aggVar + bOpAgg.aggVar;
      const lineupVar = computeLineupVariance(weights, spyRDVar, opRDVar);

      const { zAdj, kappa } = attenuateLogOdds(rawZ, lineupVar);
      const redProb = sigmoid(zAdj);
      const unattenuatedRedProb = sigmoid(rawZ);

      // Combine bootstrap weight variance + lineup RD variance for 95% CI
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
        ...rOpAgg.reliabilities,
        ...bOpAgg.reliabilities,
      ];
      const lineupConfidence = Math.round((allRel.reduce((a, b) => a + b, 0) / allRel.length) * 100);

      return {
        redProb,
        blueProb: 1 - redProb,
        unattenuatedRedProb,
        ciLow,
        ciHigh,
        ciHalf,
        kappa,
        lineupConfidence,
        contributions: FEATURE_NAMES.map((name, j) => ({
          name,
          val: weights[j] * x[j] * kappa,
        })),
      };
    }

    return {
      sampleSize: n,
      evalCount: bestEval.evalCount,
      bestLambda,
      tier2GatePct: Math.round(currentGate * 100),
      phase,
      accuracy: bestEval.accuracy,
      brier: bestEval.brier,
      logLoss: bestEval.logLoss,
      eloBaseline: bestEval.elo,
      weights,
      featureNames: FEATURE_NAMES,
      predict,
    };
  },
};
