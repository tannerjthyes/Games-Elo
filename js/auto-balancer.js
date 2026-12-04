import { MLPredictor } from './ml-predictor.js';

function combinations(arr, k) {
  const res = [];
  function helper(start, combo) {
    if (combo.length === k) {
      res.push([...combo]);
      return;
    }
    for (let i = start; i < arr.length; i++) {
      combo.push(arr[i]);
      helper(i + 1, combo);
      combo.pop();
    }
  }
  helper(0, []);
  return res;
}

export const AutoBalancer = {
  generateMatchups(attendeeIds, model, analysis, options = {}) {
    const n = attendeeIds.length;
    if (n < 4) return { fairest: [], rivalry: null };

    const { avoidRepeatSpymasters = true, avoidRepeatTeammates = false } = options;
    const lastMatch = analysis.enrichedMatches[analysis.enrichedMatches.length - 1] || null;
    const lastSpies = lastMatch ? new Set([lastMatch.redSpymaster, lastMatch.blueSpymaster]) : new Set();
    const lastRedSet = lastMatch ? new Set([lastMatch.redSpymaster, ...lastMatch.redOperatives]) : new Set();
    const lastBlueSet = lastMatch ? new Set([lastMatch.blueSpymaster, ...lastMatch.blueOperatives]) : new Set();

    const redSize = Math.ceil(n / 2);
    const teamSplits = combinations(attendeeIds, redSize);
    const seenKeys = new Set();
    const candidates = [];

    for (const redTeam of teamSplits) {
      const redSet = new Set(redTeam);
      const blueTeam = attendeeIds.filter((id) => !redSet.has(id));

      // Avoid mirror duplicates for even player counts
      const key = [redTeam.slice().sort().join(','), blueTeam.slice().sort().join(',')]
        .sort()
        .join('|');
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      // Cap candidate spymasters when > 8 players to keep evaluation instant
      const redSpyChoices = n > 8 ? redTeam.slice(0, 3) : redTeam;
      const blueSpyChoices = n > 8 ? blueTeam.slice(0, 3) : blueTeam;

      for (const redSpy of redSpyChoices) {
        const redOps = redTeam.filter((id) => id !== redSpy);
        for (const blueSpy of blueSpyChoices) {
          const blueOps = blueTeam.filter((id) => id !== blueSpy);
          const lineup = {
            redSpy,
            redOps,
            blueSpy,
            blueOps,
            startingTeam: 'red',
          };
          const pred = MLPredictor.predict(model, analysis, lineup);

          let penalty = 0;
          if (avoidRepeatSpymasters) {
            if (lastSpies.has(redSpy)) penalty += 0.08;
            if (lastSpies.has(blueSpy)) penalty += 0.08;
          }
          if (avoidRepeatTeammates && lastMatch) {
            const repeatedPairs = (team, prevSet) => {
              let count = 0;
              for (const id of team) if (prevSet.has(id)) count++;
              return count >= 2 ? 0.04 * (count - 1) : 0;
            };
            penalty += repeatedPairs(redTeam, lastRedSet) + repeatedPairs(redTeam, lastBlueSet);
          }

          const imbalance = Math.abs(pred.redProb - 0.5);
          const spread = pred.ciHigh - pred.ciLow;

          candidates.push({
            lineup,
            pred,
            score: imbalance + penalty,
            rivalryScore: spread - imbalance * 0.5,
          });
        }
      }
    }

    candidates.sort((a, b) => a.score - b.score);

    // Pick top 3 distinct team compositions
    const fairest = [];
    const usedMatchupSigs = new Set();
    for (const c of candidates) {
      const sig = `${c.lineup.redSpy}:${c.lineup.blueSpy}`;
      if (usedMatchupSigs.has(sig)) continue;
      usedMatchupSigs.add(sig);
      fairest.push(c);
      if (fairest.length === 3) break;
    }

    const rivalry =
      [...candidates]
        .filter((c) => Math.abs(c.pred.redProb - 0.5) <= 0.14)
        .sort((a, b) => b.rivalryScore - a.rivalryScore)[0] || candidates[0] || null;

    return { fairest, rivalry };
  },
};