const BASE_ELO = 1200;
const K_OVERALL = 32;
const K_SPY = 36;
const K_OP = 30;

function expectedScore(ratingA, ratingB) {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

function movMultiplier(cardsRemaining) {
  const clamped = Math.min(Math.max(Number(cardsRemaining) || 0, 0), 5);
  return 1 + 0.08 * clamped;
}

function pairKey(a, b) {
  return [a, b].sort().join('__');
}

function getArchetype(p) {
  const spyPct = p.spyGames ? p.spyWins / p.spyGames : 0.5;
  const opPct = p.opGames ? p.opWins / p.opGames : 0.5;
  if (p.games < 3) return 'Rookie Agent';
  if (p.spyGames >= 3 && spyPct >= 0.62 && spyPct - opPct >= 0.12) return 'Mastermind';
  if (p.opGames >= 3 && opPct >= 0.62 && opPct - spyPct >= 0.12) return 'Field Ace';
  if (spyPct >= 0.55 && opPct >= 0.55 && p.spyGames >= 2 && p.opGames >= 2) return 'Two-Way Threat';
  if (p.assassinLosses >= 2 && p.assassinLosses / p.games >= 0.2) return 'Chaos Agent';
  return 'Clutch Veteran';
}

export const EloEngine = {
  compute(players, matches) {
    const playerMap = new Map();
    for (const pl of players) {
      playerMap.set(pl.id, {
        id: pl.id,
        name: pl.name,
        overallElo: BASE_ELO,
        spyElo: BASE_ELO,
        opElo: BASE_ELO,
        peakOverallElo: BASE_ELO,
        peakSpyElo: BASE_ELO,
        peakOpElo: BASE_ELO,
        games: 0,
        wins: 0,
        losses: 0,
        spyGames: 0,
        spyWins: 0,
        opGames: 0,
        opWins: 0,
        assassinWins: 0,
        assassinLosses: 0,
        assassinLossesAsSpy: 0,
        assassinLossesAsOp: 0,
        streak: 0,
        recent: [],
        history: [{ matchIndex: 0, overall: BASE_ELO, spy: BASE_ELO, op: BASE_ELO }],
      });
    }

    const ensurePlayer = (id) => {
      if (!playerMap.has(id)) {
        playerMap.set(id, {
          id,
          name: id,
          overallElo: BASE_ELO,
          spyElo: BASE_ELO,
          opElo: BASE_ELO,
          peakOverallElo: BASE_ELO,
          peakSpyElo: BASE_ELO,
          peakOpElo: BASE_ELO,
          games: 0, wins: 0, losses: 0,
          spyGames: 0, spyWins: 0, opGames: 0, opWins: 0,
          assassinWins: 0, assassinLosses: 0, assassinLossesAsSpy: 0, assassinLossesAsOp: 0,
          streak: 0, recent: [],
          history: [{ matchIndex: 0, overall: BASE_ELO, spy: BASE_ELO, op: BASE_ELO }],
        });
      }
      return playerMap.get(id);
    };

    const sortedMatches = [...matches].sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return (a.createdAt || 0) - (b.createdAt || 0);
    });

    const spyOpMap = new Map();       // `${spyId}::${opId}`
    const teammateMap = new Map();    // sorted `${a}__${b}`
    const h2hMap = new Map();         // `${a}::${b}` wins of a over b
    const compMap = new Map();        // `${spy}|${sortedOps}`
    const weekNetElo = new Map();     // week -> Map<playerId, delta>
    const enrichedMatches = [];

    let redWins = 0;
    let blueWins = 0;
    let assassinGames = 0;

    sortedMatches.forEach((m, idx) => {
      const redIds = [m.redSpymaster, ...m.redOperatives];
      const blueIds = [m.blueSpymaster, ...m.blueOperatives];
      const redPlayers = redIds.map(ensurePlayer);
      const bluePlayers = blueIds.map(ensurePlayer);

      const redAvgOverall = redPlayers.reduce((s, p) => s + p.overallElo, 0) / redPlayers.length;
      const blueAvgOverall = bluePlayers.reduce((s, p) => s + p.overallElo, 0) / bluePlayers.length;

      const redRoleComposite =
        0.5 * ensurePlayer(m.redSpymaster).spyElo +
        0.5 * (m.redOperatives.reduce((s, id) => s + ensurePlayer(id).opElo, 0) / m.redOperatives.length);
      const blueRoleComposite =
        0.5 * ensurePlayer(m.blueSpymaster).spyElo +
        0.5 * (m.blueOperatives.reduce((s, id) => s + ensurePlayer(id).opElo, 0) / m.blueOperatives.length);

      const expRedOverall = expectedScore(redAvgOverall, blueAvgOverall);
      const expRedRole = expectedScore(redRoleComposite, blueRoleComposite);
      const redWon = m.winner === 'red';
      const scoreRed = redWon ? 1 : 0;
      const mult = movMultiplier(m.cardsRemaining);

      if (redWon) redWins++;
      else blueWins++;
      if (m.winType === 'assassin') assassinGames++;

      const overallDeltaRed = K_OVERALL * mult * (scoreRed - expRedOverall);
      const spyDeltaRed = K_SPY * mult * (scoreRed - expRedRole);
      const opDeltaRed = K_OP * mult * (scoreRed - expRedRole);

      if (!weekNetElo.has(m.week)) weekNetElo.set(m.week, new Map());
      const weekMap = weekNetElo.get(m.week);

      const applySide = (spyId, opIds, won, dOverall, dSpy, dOp) => {
        const allIds = [spyId, ...opIds];
        for (const id of allIds) {
          const p = ensurePlayer(id);
          const isSpy = id === spyId;
          p.games += 1;
          if (won) {
            p.wins += 1;
            p.streak = p.streak >= 0 ? p.streak + 1 : 1;
          } else {
            p.losses += 1;
            p.streak = p.streak <= 0 ? p.streak - 1 : -1;
          }
          p.recent.push(won ? 1 : 0);
          if (p.recent.length > 5) p.recent.shift();

          p.overallElo += dOverall;
          weekMap.set(id, (weekMap.get(id) || 0) + dOverall);

          if (isSpy) {
            p.spyGames += 1;
            if (won) p.spyWins += 1;
            p.spyElo += dSpy;
          } else {
            p.opGames += 1;
            if (won) p.opWins += 1;
            p.opElo += dOp;
          }

          if (m.winType === 'assassin') {
            if (won) p.assassinWins += 1;
            else {
              p.assassinLosses += 1;
              if (isSpy) p.assassinLossesAsSpy += 1;
              else p.assassinLossesAsOp += 1;
            }
          }

          p.peakOverallElo = Math.max(p.peakOverallElo, p.overallElo);
          p.peakSpyElo = Math.max(p.peakSpyElo, p.spyElo);
          p.peakOpElo = Math.max(p.peakOpElo, p.opElo);
          p.history.push({
            matchIndex: idx + 1,
            overall: Math.round(p.overallElo),
            spy: Math.round(p.spyElo),
            op: Math.round(p.opElo),
          });
        }

        // Exact composition tracking
        const sortedOps = [...opIds].sort();
        const cKey = `${spyId}|${sortedOps.join(',')}`;
        const comp = compMap.get(cKey) || { spyId, opIds: sortedOps, games: 0, wins: 0 };
        comp.games += 1;
        if (won) comp.wins += 1;
        compMap.set(cKey, comp);

        // Spy -> Op pairs
        for (const opId of opIds) {
          const key = `${spyId}::${opId}`;
          const rec = spyOpMap.get(key) || { spyId, opId, games: 0, wins: 0 };
          rec.games += 1;
          if (won) rec.wins += 1;
          spyOpMap.set(key, rec);
        }

        // All teammates (unordered)
        for (let i = 0; i < allIds.length; i++) {
          for (let j = i + 1; j < allIds.length; j++) {
            const key = pairKey(allIds[i], allIds[j]);
            const rec = teammateMap.get(key) || { a: allIds[i], b: allIds[j], games: 0, wins: 0 };
            rec.games += 1;
            if (won) rec.wins += 1;
            teammateMap.set(key, rec);
          }
        }
      };

      applySide(m.redSpymaster, m.redOperatives, redWon, overallDeltaRed, spyDeltaRed, opDeltaRed);
      applySide(m.blueSpymaster, m.blueOperatives, !redWon, -overallDeltaRed, -spyDeltaRed, -opDeltaRed);

      // Head-to-head
      for (const rId of redIds) {
        for (const bId of blueIds) {
          const k1 = `${rId}::${bId}`;
          const k2 = `${bId}::${rId}`;
          const r1 = h2hMap.get(k1) || { games: 0, wins: 0 };
          const r2 = h2hMap.get(k2) || { games: 0, wins: 0 };
          r1.games += 1;
          r2.games += 1;
          if (redWon) r1.wins += 1;
          else r2.wins += 1;
          h2hMap.set(k1, r1);
          h2hMap.set(k2, r2);
        }
      }

      const winnerExpected = redWon ? expRedOverall : 1 - expRedOverall;
      enrichedMatches.push({
        ...m,
        matchIndex: idx + 1,
        expectedRedWin: expRedOverall,
        eloSwing: Math.round(Math.abs(overallDeltaRed)),
        upsetMagnitude: 1 - winnerExpected,
      });
    });

    // Finalize player stats
    const playerStats = Array.from(playerMap.values()).map((p) => ({
      ...p,
      overallElo: Math.round(p.overallElo),
      spyElo: Math.round(p.spyElo),
      opElo: Math.round(p.opElo),
      peakOverallElo: Math.round(p.peakOverallElo),
      winPct: p.games ? p.wins / p.games : 0,
      spyWinPct: p.spyGames ? p.spyWins / p.spyGames : null,
      opWinPct: p.opGames ? p.opWins / p.opGames : null,
      recentWinPct: p.recent.length ? p.recent.reduce((a, b) => a + b, 0) / p.recent.length : 0.5,
      archetype: getArchetype(p),
    }));

    const statsById = Object.fromEntries(playerStats.map((p) => [p.id, p]));

    // Spy -> Op Synergy Lift
    const spyOpPairs = Array.from(spyOpMap.values()).map((pair) => {
      const spy = statsById[pair.spyId];
      const op = statsById[pair.opId];
      const winPct = pair.wins / pair.games;
      const baseline = ((spy?.spyWinPct ?? 0.5) + (op?.opWinPct ?? 0.5)) / 2;
      return {
        ...pair,
        winPct,
        synergyLift: winPct - baseline,
      };
    });

    const compositions = Array.from(compMap.values()).map((c) => ({
      ...c,
      winPct: c.wins / c.games,
    }));

    // Superlatives
    const qualifiedSpy = playerStats.filter((p) => p.spyGames >= 3);
    const qualifiedOp = playerStats.filter((p) => p.opGames >= 3);
    const qualifiedDuos = spyOpPairs.filter((d) => d.games >= 3);

    const superlatives = {
      mastermind: [...qualifiedSpy].sort((a, b) => b.spyElo - a.spyElo)[0] || null,
      fieldAce: [...qualifiedOp].sort((a, b) => b.opElo - a.opElo)[0] || null,
      dynamicDuo: [...qualifiedDuos].sort((a, b) => b.winPct - a.winPct || b.synergyLift - a.synergyLift)[0] || null,
      biggestUpset: [...enrichedMatches].sort((a, b) => b.upsetMagnitude - a.upsetMagnitude)[0] || null,
      assassinMagnet: [...playerStats].filter((p) => p.assassinLosses > 0).sort((a, b) => b.assassinLosses - a.assassinLosses)[0] || null,
    };

    // Weekly Session Recaps
    const sessions = [];
    const weeks = [...new Set(enrichedMatches.map((m) => m.week))].sort((a, b) => b - a);
    for (const week of weeks) {
      const wMatches = enrichedMatches.filter((m) => m.week === week);
      const netMap = weekNetElo.get(week) || new Map();
      let mvpId = null;
      let bestDelta = -Infinity;
      for (const [pid, delta] of netMap.entries()) {
        if (delta > bestDelta) {
          bestDelta = delta;
          mvpId = pid;
        }
      }
      sessions.push({
        week,
        date: wMatches[wMatches.length - 1]?.date || '',
        games: wMatches.length,
        redWins: wMatches.filter((m) => m.winner === 'red').length,
        blueWins: wMatches.filter((m) => m.winner === 'blue').length,
        mvpId,
        mvpDelta: mvpId ? Math.round(bestDelta) : 0,
        matches: wMatches.reverse(),
      });
    }

    return {
      totalGames: sortedMatches.length,
      redWins,
      blueWins,
      assassinGames,
      playerStats,
      statsById,
      enrichedMatches,
      compositions,
      spyOpPairs,
      spyOpMap,
      teammateMap,
      h2hMap,
      superlatives,
      sessions,
    };
  },

  buildDossier(playerId, analysis) {
    const p = analysis.statsById[playerId];
    if (!p) return null;

    const partnerRecords = [];
    for (const [key, rec] of analysis.teammateMap.entries()) {
      const [a, b] = key.split('__');
      if (a === playerId || b === playerId) {
        const otherId = a === playerId ? b : a;
        if (rec.games >= 2) {
          partnerRecords.push({ id: otherId, games: rec.games, wins: rec.wins, winPct: rec.wins / rec.games });
        }
      }
    }
    partnerRecords.sort((a, b) => b.winPct - a.winPct || b.games - a.games);

    const vsRecords = [];
    for (const [key, rec] of analysis.h2hMap.entries()) {
      const [a, b] = key.split('::');
      if (a === playerId && rec.games >= 2) {
        vsRecords.push({ id: b, games: rec.games, wins: rec.wins, winPct: rec.wins / rec.games });
      }
    }
    vsRecords.sort((a, b) => b.winPct - a.winPct || b.games - a.games);

    return {
      player: p,
      bestPartner: partnerRecords[0] || null,
      toughestPartner: partnerRecords.length > 1 ? partnerRecords[partnerRecords.length - 1] : null,
      favoriteVictim: vsRecords[0] || null,
      nemesis: vsRecords.length > 1 ? vsRecords[vsRecords.length - 1] : null,
    };
  },
};