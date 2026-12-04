const FEATURE_NAMES = [
  'Spymaster Elo Edge',
  'Operative Elo Edge',
  'Spy→Op Chemistry',
  '9-Word Start Edge',
  'Recent 5-Game Form',
];

function sigmoid(z) {
  if (z > 20) return 0.999999998;
  if (z < -20) return 0.000000002;
  return 1 / (1 + Math.exp(-z));
}

function ebPairRate(wins, games, prior = 0.5, weight = 2) {
  return (wins + weight * prior) / (games + weight);
}

function fitLogistic(X, y, lambda = 0.35, lr = 0.08, epochs = 500) {
  const n = X.length;
  const d = X[0].length;
  const w = new Array(d).fill(0);
  let bias = 0;

  for (let ep = 0; ep < epochs; ep++) {
    const gradW = new Array(d).fill(0);
    let gradB = 0;
    for (let i = 0; i < n; i++) {
      let z = bias;
      for (let j = 0; j < d; j++) z += w[j] * X[i][j];
      const err = sigmoid(z) - y[i];
      gradB += err;
      for (let j = 0; j < d; j++) gradW[j] += err * X[i][j];
    }
    bias -= (lr * gradB) / n;
    for (let j = 0; j < d; j++) {
      w[j] -= lr * (gradW[j] / n + (lambda * w[j]) / n);
    }
  }
  return { w, bias };
}

function predictFromWeights(weights, features) {
  let z = weights.bias;
  for (let j = 0; j < features.length; j++) z += weights.w[j] * features[j];
  return sigmoid(z);
}

export const MLPredictor = {
  FEATURE_NAMES,

  train(players, matches) {
    const sorted = [...matches].sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return (a.createdAt || 0) - (b.createdAt || 0);
    });

    const status =
      sorted.length < 10 ? 'Calibrating' : sorted.length < 24 ? 'Emerging' : 'Trained';

    // Chronological pre-match state to avoid data leakage
    const spyElo = {};
    const opElo = {};
    const recent = {};
    const pairStats = new Map();

    const getSpy = (id) => spyElo[id] ?? 1200;
    const getOp = (id) => opElo[id] ?? 1200;
    const getForm = (id) => {
      const arr = recent[id] || [];
      return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0.5;
    };
    const teamChem = (spyId, opIds) => {
      let sum = 0;
      for (const opId of opIds) {
        const rec = pairStats.get(`${spyId}::${opId}`) || { wins: 0, games: 0 };
        sum += ebPairRate(rec.wins, rec.games);
      }
      return sum / opIds.length;
    };

    const X = [];
    const y = [];

    for (const m of sorted) {
      const redOpsAvg = m.redOperatives.reduce((s, id) => s + getOp(id), 0) / m.redOperatives.length;
      const blueOpsAvg = m.blueOperatives.reduce((s, id) => s + getOp(id), 0) / m.blueOperatives.length;
      const redIds = [m.redSpymaster, ...m.redOperatives];
      const blueIds = [m.blueSpymaster, ...m.blueOperatives];
      const redForm = redIds.reduce((s, id) => s + getForm(id), 0) / redIds.length;
      const blueForm = blueIds.reduce((s, id) => s + getForm(id), 0) / blueIds.length;

      const row = [
        (getSpy(m.redSpymaster) - getSpy(m.blueSpymaster)) / 100,
        (redOpsAvg - blueOpsAvg) / 100,
        (teamChem(m.redSpymaster, m.redOperatives) - teamChem(m.blueSpymaster, m.blueOperatives)) * 4,
        m.startingTeam === 'red' ? 1 : -1,
        (redForm - blueForm) * 2,
      ];
      X.push(row);
      y.push(m.winner === 'red' ? 1 : 0);

      // Update running state after extracting features
      const redComp = 0.5 * getSpy(m.redSpymaster) + 0.5 * redOpsAvg;
      const blueComp = 0.5 * getSpy(m.blueSpymaster) + 0.5 * blueOpsAvg;
      const expRed = 1 / (1 + Math.pow(10, (blueComp - redComp) / 400));
      const scoreRed = m.winner === 'red' ? 1 : 0;
      const mult = 1 + 0.08 * Math.min(Math.max(Number(m.cardsRemaining) || 0, 0), 5);

      spyElo[m.redSpymaster] = getSpy(m.redSpymaster) + 36 * mult * (scoreRed - expRed);
      spyElo[m.blueSpymaster] = getSpy(m.blueSpymaster) - 36 * mult * (scoreRed - expRed);
      for (const id of m.redOperatives) opElo[id] = getOp(id) + 30 * mult * (scoreRed - expRed);
      for (const id of m.blueOperatives) opElo[id] = getOp(id) - 30 * mult * (scoreRed - expRed);

      for (const id of redIds) {
        recent[id] = [...(recent[id] || []), scoreRed].slice(-5);
      }
      for (const id of blueIds) {
        recent[id] = [...(recent[id] || []), 1 - scoreRed].slice(-5);
      }
      for (const opId of m.redOperatives) {
        const k = `${m.redSpymaster}::${opId}`;
        const rec = pairStats.get(k) || { wins: 0, games: 0 };
        rec.games += 1;
        if (scoreRed) rec.wins += 1;
        pairStats.set(k, rec);
      }
      for (const opId of m.blueOperatives) {
        const k = `${m.blueSpymaster}::${opId}`;
        const rec = pairStats.get(k) || { wins: 0, games: 0 };
        rec.games += 1;
        if (!scoreRed) rec.wins += 1;
        pairStats.set(k, rec);
      }
    }

    // Prior weights when sample size is very small
    const prior = { w: [0.55, 0.45, 0.35, 0.12, 0.2], bias: 0 };

    if (X.length < 6) {
      return {
        status,
        sampleSize: X.length,
        weights: prior,
        bootstraps: [prior],
        accuracy: null,
        brier: null,
        logLoss: null,
      };
    }

    const learned = fitLogistic(X, y);
    // Shrink gently toward prior when < 20 games
    const alpha = Math.min(1, X.length / 20);
    const weights = {
      bias: learned.bias * alpha,
      w: learned.w.map((val, j) => val * alpha + prior.w[j] * (1 - alpha)),
    };

    // Walk-forward backtest on second half of matches
    let correct = 0;
    let brierSum = 0;
    let llSum = 0;
    let evalCount = 0;
    const startEval = Math.max(5, Math.floor(X.length * 0.4));

    for (let i = startEval; i < X.length; i++) {
      const mSub = fitLogistic(X.slice(0, i), y.slice(0, i), 0.4, 0.08, 300);
      const p = predictFromWeights(mSub, X[i]);
      if ((p >= 0.5 && y[i] === 1) || (p < 0.5 && y[i] === 0)) correct += 1;
      brierSum += Math.pow(p - y[i], 2);
      llSum += -(y[i] * Math.log(p) + (1 - y[i]) * Math.log(1 - p));
      evalCount += 1;
    }

    // Bootstrap ensemble (40 resamples) for 95% confidence intervals
    const bootstraps = [];
    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let b = 0; b < 40; b++) {
      const bx = [];
      const by = [];
      for (let i = 0; i < X.length; i++) {
        const idx = Math.floor(rand() * X.length);
        bx.push(X[idx]);
        by.push(y[idx]);
      }
      bootstraps.push(fitLogistic(bx, by, 0.4, 0.08, 250));
    }

    return {
      status,
      sampleSize: X.length,
      weights,
      bootstraps,
      accuracy: evalCount ? correct / evalCount : null,
      brier: evalCount ? brierSum / evalCount : null,
      logLoss: evalCount ? llSum / evalCount : null,
    };
  },

  extractCurrentFeatures(analysis, lineup) {
    const getStat = (id) =>
      analysis.statsById[id] || { spyElo: 1200, opElo: 1200, recentWinPct: 0.5 };
    const redOpsAvg =
      lineup.redOps.reduce((s, id) => s + getStat(id).opElo, 0) / lineup.redOps.length;
    const blueOpsAvg =
      lineup.blueOps.reduce((s, id) => s + getStat(id).opElo, 0) / lineup.blueOps.length;

    const chem = (spyId, ops) => {
      let total = 0;
      for (const opId of ops) {
        const rec = analysis.spyOpMap.get(`${spyId}::${opId}`) || { wins: 0, games: 0 };
        total += ebPairRate(rec.wins, rec.games);
      }
      return total / ops.length;
    };

    const redIds = [lineup.redSpy, ...lineup.redOps];
    const blueIds = [lineup.blueSpy, ...lineup.blueOps];
    const redForm = redIds.reduce((s, id) => s + getStat(id).recentWinPct, 0) / redIds.length;
    const blueForm = blueIds.reduce((s, id) => s + getStat(id).recentWinPct, 0) / blueIds.length;

    return [
      (getStat(lineup.redSpy).spyElo - getStat(lineup.blueSpy).spyElo) / 100,
      (redOpsAvg - blueOpsAvg) / 100,
      (chem(lineup.redSpy, lineup.redOps) - chem(lineup.blueSpy, lineup.blueOps)) * 4,
      lineup.startingTeam === 'red' ? 1 : -1,
      (redForm - blueForm) * 2,
    ];
  },

  predict(model, analysis, lineup) {
    const feats = this.extractCurrentFeatures(analysis, lineup);
    const redProb = predictFromWeights(model.weights, feats);
    const bootProbs = model.bootstraps
      .map((bw) => predictFromWeights(bw, feats))
      .sort((a, b) => a - b);

    const ciLow = bootProbs[Math.floor(bootProbs.length * 0.05)] ?? Math.max(0.05, redProb - 0.12);
    const ciHigh = bootProbs[Math.floor(bootProbs.length * 0.95)] ?? Math.min(0.95, redProb + 0.12);

    const contributions = FEATURE_NAMES.map((label, j) => ({
      label,
      logOdds: model.weights.w[j] * feats[j],
      weight: model.weights.w[j],
    }));

    return {
      redProb,
      blueProb: 1 - redProb,
      ciLow: Math.min(ciLow, redProb),
      ciHigh: Math.max(ciHigh, redProb),
      contributions,
    };
  },

  suggestFairestSwap(model, analysis, lineup) {
    const base = this.predict(model, analysis, lineup);
    let best = {
      diff: Math.abs(base.redProb - 0.5),
      lineup,
      pred: base,
      description: 'Current teams are already optimal.',
    };

    const redAll = [lineup.redSpy, ...lineup.redOps];
    const blueAll = [lineup.blueSpy, ...lineup.blueOps];
    const nameOf = (id) => analysis.statsById[id]?.name || id;

    for (const rId of redAll) {
      for (const bId of blueAll) {
        const next = {
          startingTeam: lineup.startingTeam,
          redSpy: lineup.redSpy === rId ? bId : lineup.redSpy,
          blueSpy: lineup.blueSpy === bId ? rId : lineup.blueSpy,
          redOps: lineup.redOps.map((id) => (id === rId ? bId : id)),
          blueOps: lineup.blueOps.map((id) => (id === bId ? rId : id)),
        };
        const pred = this.predict(model, analysis, next);
        const diff = Math.abs(pred.redProb - 0.5);
        if (diff + 0.001 < best.diff) {
          best = {
            diff,
            lineup: next,
            pred,
            description: `Swap ${nameOf(rId)} (Red) ↔ ${nameOf(bId)} (Blue)`,
          };
        }
      }
    }
    return best;
  },
};