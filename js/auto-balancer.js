export const AutoBalancer = {
  generate(attendees, mlModel, lastMatch, opts) {
    const n = attendees.length;
    if (n < 4 || n > 10) return { fairest: [], rivalry: null };
    const half = Math.floor(n / 2);
    const candidates = [];

    const lastSpies = lastMatch ? new Set([lastMatch.redSpy, lastMatch.blueSpy]) : new Set();
    const lastRedSet = lastMatch ? new Set([lastMatch.redSpy, ...lastMatch.redOps]) : new Set();
    const lastBlueSet = lastMatch ? new Set([lastMatch.blueSpy, ...lastMatch.blueOps]) : new Set();

    const combine = (start, chosen) => {
      if (chosen.length === half) {
        if (n % 2 === 0 && chosen[0] !== attendees[0]) return;
        const redSet = new Set(chosen);
        const blueTeam = attendees.filter((p) => !redSet.has(p));

        chosen.forEach((rSpy) => {
          if (opts.avoidSpies && lastSpies.has(rSpy) && n >= 5) return;
          const rOps = chosen.filter((p) => p !== rSpy);
          blueTeam.forEach((bSpy) => {
            if (opts.avoidSpies && lastSpies.has(bSpy) && n >= 5) return;
            const bOps = blueTeam.filter((p) => p !== bSpy);

            if (opts.avoidMates && lastMatch) {
              const sameRed = chosen.every((p) => lastRedSet.has(p)) || chosen.every((p) => lastBlueSet.has(p));
              if (sameRed) return;
            }

            const pred = mlModel.predict(rSpy, rOps, bSpy, bOps, 'Red');
            candidates.push({
              rSpy,
              rOps,
              bSpy,
              bOps,
              redProb: pred.redProb,
              diffFromEven: Math.abs(pred.redProb - 0.5),
            });
          });
        });
        return;
      }
      for (let i = start; i <= n - (half - chosen.length); i++) {
        chosen.push(attendees[i]);
        combine(i + 1, chosen);
        chosen.pop();
      }
    };

    combine(0, []);
    if (!candidates.length) return { fairest: [], rivalry: null };

    candidates.sort((a, b) => a.diffFromEven - b.diffFromEven);
    const fairest = candidates.slice(0, 3);
    const rivalry = candidates[Math.min(candidates.length - 1, Math.floor(candidates.length * 0.85))];

    return { fairest, rivalry };
  },
};