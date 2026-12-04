const FEATURE_NAMES = [
  'Spymaster Elo Diff',
  'Operative Elo Diff',
  'Pair Chemistry Lift',
  'Starting Team (9w)',
  'Recent 5-Game Form',
];

const sigmoid = (z) => 1 / (1 + Math.exp(-Math.max(-18, Math.min(18, z))));

function fitLogistic(rows, lambda) {
  const w = [0, 0.45, 0.35, 0.35, 0.15, 0.15];
  const n = rows.length;
  if (n === 0) return w;

  const lr = 0.18;
  const epochs = 380;
  for (let ep = 0; ep < epochs; ep++) {
    const g = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      const r = rows[i];
      const x = [1, r.spyEloDiff, r.opEloDiff, r.chemDiff, r.startAdv, r.formDiff];
      let z = 0;
      for (let j = 0; j < 6; j++) z += w[j] * x[j];
      const err = sigmoid(z) - r.y;
      for (let j = 0; j < 6; j++) g[j] += err * x[j];
    }
    for (let j = 0; j < 6; j++) {
      const reg = j === 0 ? 0.1 * w[j] : lambda * w[j];
      w[j] -= lr * (g[j] / n + reg / Math.max(5, n));
    }
  }
  return w;
}

export const MLPredictor = {
  train(engineData) {
    const rows = engineData.mlTrainingRows;
    const n = rows.length;
    const lambda = n < 10 ? 2.2 : n < 25 ? 1.1 : 0.65;
    const weights = fitLogistic(rows, lambda);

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
        bootstrapWeights.push(fitLogistic(sample, lambda));
      }
    }

    let correct = 0;
    let brier = 0;
    let logLoss = 0;
    rows.forEach((r) => {
      const x = [1, r.spyEloDiff, r.opEloDiff, r.chemDiff, r.startAdv, r.formDiff];
      let z = 0;
      for (let j = 0; j < 6; j++) z += weights[j] * x[j];
      const p = Math.max(0.001, Math.min(0.999, sigmoid(z)));
      if ((p >= 0.5 ? 1 : 0) === r.y) correct++;
      brier += Math.pow(p - r.y, 2);
      logLoss += -(r.y * Math.log(p) + (1 - r.y) * Math.log(1 - p));
    });

    const phase = n < 10 ? 'Calibrating' : n < 25 ? 'Emerging' : 'Trained';

    function predict(redSpy, redOps, blueSpy, blueOps, startingTeam = 'Red') {
      const st = engineData.stats;
      const spyOpMap = engineData.spyOpMap;

      const rSpyElo = st[redSpy]?.spyElo ?? 1200;
      const bSpyElo = st[blueSpy]?.spyElo ?? 1200;
      const rOpElo = redOps.reduce((s, p) => s + (st[p]?.opElo ?? 1200), 0) / Math.max(1, redOps.length);
      const bOpElo = blueOps.reduce((s, p) => s + (st[p]?.opElo ?? 1200), 0) / Math.max(1, blueOps.length);

      const getChem = (spy, ops) => {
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

      const getForm = (roster) => {
        const vals = roster.map((p) => {
          const r = (st[p]?.recentResults || []).slice(-5);
          return r.length ? r.reduce((a, b) => a + b, 0) / r.length : 0.5;
        });
        return vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
      };

      const x = [
        1,
        (rSpyElo - bSpyElo) / 100,
        (rOpElo - bOpElo) / 100,
        getChem(redSpy, redOps) - getChem(blueSpy, blueOps),
        startingTeam === 'Red' ? 1 : -1,
        getForm([redSpy, ...redOps]) - getForm([blueSpy, ...blueOps]),
      ];

      let z = 0;
      for (let j = 0; j < 6; j++) z += weights[j] * x[j];
      const redProb = sigmoid(z);

      let ciHalf = 0.14;
      if (bootstrapWeights.length > 0) {
        const probs = bootstrapWeights
          .map((bw) => {
            let bz = 0;
            for (let j = 0; j < 6; j++) bz += bw[j] * x[j];
            return sigmoid(bz);
          })
          .sort((a, b) => a - b);
        const low = probs[Math.floor(probs.length * 0.025)];
        const high = probs[Math.floor(probs.length * 0.975)];
        ciHalf = Math.max(0.015, (high - low) / 2);
      }

      return {
        redProb,
        blueProb: 1 - redProb,
        ciHalf,
        contributions: [
          { name: FEATURE_NAMES[0], val: weights[1] * x[1] },
          { name: FEATURE_NAMES[1], val: weights[2] * x[2] },
          { name: FEATURE_NAMES[2], val: weights[3] * x[3] },
          { name: FEATURE_NAMES[3], val: weights[4] * x[4] },
          { name: FEATURE_NAMES[4], val: weights[5] * x[5] },
        ],
      };
    }

    return {
      sampleSize: n,
      phase,
      accuracy: n ? (correct / n) * 100 : null,
      brier: n ? brier / n : null,
      logLoss: n ? logLoss / n : null,
      weights: weights.slice(1),
      featureNames: FEATURE_NAMES,
      predict,
    };
  },
};