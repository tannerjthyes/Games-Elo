const BASE = 1200;
const K_OVERALL = 32;
const K_SPY = 36;
const K_OP = 30;

export const EloEngine = {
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
    const teammateMap = {};
    const rivalMap = {};
    const exactCompMap = {};
    const mlTrainingRows = [];

    let redWins = 0;
    let blueWins = 0;
    let startWins = 0;
    let assassinGames = 0;
    let biggestUpset = null;

    sorted.forEach((m) => {
      const redRoster = [m.redSpy, ...m.redOps];
      const blueRoster = [m.blueSpy, ...m.blueOps];
      const redWon = m.winner === 'Red';
      if (redWon) redWins++;
      else blueWins++;
      if (m.winner === m.startingTeam) startWins++;
      if (m.winType === 'Opponent Hit Assassin') assassinGames++;

      const preRedSpyElo = stats[m.redSpy].spyElo;
      const preBlueSpyElo = stats[m.blueSpy].spyElo;
      const preRedOpElo = m.redOps.reduce((s, p) => s + stats[p].opElo, 0) / Math.max(1, m.redOps.length);
      const preBlueOpElo = m.blueOps.reduce((s, p) => s + stats[p].opElo, 0) / Math.max(1, m.blueOps.length);

      const getForm = (roster) => {
        const vals = roster.map((p) => {
          const r = stats[p].recentResults.slice(-5);
          return r.length ? r.reduce((a, b) => a + b, 0) / r.length : 0.5;
        });
        return vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
      };

      const getPreChemLift = (spy, ops) => {
        if (!ops.length) return 0;
        let total = 0;
        ops.forEach((op) => {
          const rec = spyOpMap[`${spy}→${op}`];
          if (rec && rec.games > 0) {
            const raw = rec.wins / rec.games;
            const sBase = (stats[spy].spyWins + 1) / (stats[spy].spyWins + stats[spy].spyLosses + 2);
            const oBase = (stats[op].opWins + 1) / (stats[op].opWins + stats[op].opLosses + 2);
            const exp = (sBase + oBase) / 2;
            total += ((raw - exp) * rec.games) / (rec.games + 4);
          }
        });
        return total / ops.length;
      };

      mlTrainingRows.push({
        matchId: m.id,
        y: redWon ? 1 : 0,
        spyEloDiff: (preRedSpyElo - preBlueSpyElo) / 100,
        opEloDiff: (preRedOpElo - preBlueOpElo) / 100,
        chemDiff: getPreChemLift(m.redSpy, m.redOps) - getPreChemLift(m.blueSpy, m.blueOps),
        startAdv: m.startingTeam === 'Red' ? 1 : -1,
        formDiff: getForm(redRoster) - getForm(blueRoster),
      });

      const cardsLeft = Math.max(0, Math.min(8, Number(m.cardsRemaining) || 0));
      const movMult = 1 + 0.08 * Math.min(cardsLeft, 5);

      const redAvg = redRoster.reduce((s, p) => s + stats[p].overallElo, 0) / redRoster.length;
      const blueAvg = blueRoster.reduce((s, p) => s + stats[p].overallElo, 0) / blueRoster.length;
      const expRedOverall = 1 / (1 + Math.pow(10, (blueAvg - redAvg) / 400));
      const actualRed = redWon ? 1 : 0;
      const redDelta = Math.round(K_OVERALL * movMult * (actualRed - expRedOverall));
      const blueDelta = -redDelta;

      matchMeta[m.id] = { redDelta, blueDelta, movMult, expRedOverall };

      const winnerDelta = redWon ? redDelta : blueDelta;
      if (!biggestUpset || winnerDelta > biggestUpset.delta) {
        biggestUpset = { match: m, delta: winnerDelta, winner: m.winner };
      }

      const expRedSpy = 1 / (1 + Math.pow(10, (preBlueSpyElo - preRedSpyElo) / 400));
      const spyDelta = Math.round(K_SPY * movMult * (actualRed - expRedSpy));
      stats[m.redSpy].spyElo += spyDelta;
      stats[m.blueSpy].spyElo -= spyDelta;

      const expRedOp = 1 / (1 + Math.pow(10, (preBlueOpElo - preRedOpElo) / 400));
      const opDelta = Math.round(K_OP * movMult * (actualRed - expRedOp));
      m.redOps.forEach((p) => { stats[p].opElo += opDelta; });
      m.blueOps.forEach((p) => { stats[p].opElo -= opDelta; });

      const applyTeam = (roster, spy, ops, won, delta, teamColor) => {
        roster.forEach((p) => {
          const st = stats[p];
          st.overallElo += delta;
          if (st.overallElo > st.peakElo) st.peakElo = st.overallElo;
          if (won) {
            st.wins++;
            st.streak = st.streak >= 0 ? st.streak + 1 : 1;
          } else {
            st.losses++;
            st.streak = st.streak <= 0 ? st.streak - 1 : -1;
          }
          st.recentResults.push(won ? 1 : 0);
          st.matchLog.push({ match: m, team: teamColor, role: p === spy ? 'Spymaster' : 'Operative', won, delta });
        });
        if (won) {
          stats[spy].spyWins++;
          ops.forEach((o) => stats[o].opWins++);
        } else {
          stats[spy].spyLosses++;
          ops.forEach((o) => stats[o].opLosses++);
          if (m.winType === 'Opponent Hit Assassin') {
            stats[spy].assassinSpyLosses++;
            ops.forEach((o) => stats[o].assassinOpLosses++);
          }
        }
      };

      applyTeam(redRoster, m.redSpy, m.redOps, redWon, redDelta, 'Red');
      applyTeam(blueRoster, m.blueSpy, m.blueOps, !redWon, blueDelta, 'Blue');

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
      spyOpPairs,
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
        biggestUpset,
      },
    };
  },
};