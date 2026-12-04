export function createSampleSeason() {
  const players = [
    { id: 'p_alex', name: 'Alex' },
    { id: 'p_maya', name: 'Maya' },
    { id: 'p_jordan', name: 'Jordan' },
    { id: 'p_sam', name: 'Sam' },
    { id: 'p_riley', name: 'Riley' },
    { id: 'p_devon', name: 'Devon' },
    { id: 'p_casey', name: 'Casey' },
  ];

  const rawMatches = [
    // [week, date, start, winner, winType, cardsLeft, redSpy, redOps, blueSpy, blueOps, note]
    [1, '2026-10-08', 'red', 'red', 'normal', 2, 'p_alex', ['p_maya'], 'p_jordan', ['p_sam'], 'Clean 3-word opener'],
    [1, '2026-10-08', 'blue', 'blue', 'normal', 1, 'p_sam', ['p_riley'], 'p_maya', ['p_alex'], 'Down to the final card'],
    [1, '2026-10-08', 'red', 'blue', 'assassin', 3, 'p_jordan', ['p_devon'], 'p_alex', ['p_casey'], 'Red touched assassin on turn 4'],
    [1, '2026-10-08', 'blue', 'red', 'normal', 2, 'p_maya', ['p_riley', 'p_casey'], 'p_devon', ['p_sam', 'p_jordan'], '6-player finale'],

    [2, '2026-10-15', 'red', 'red', 'normal', 3, 'p_alex', ['p_maya', 'p_sam'], 'p_riley', ['p_jordan', 'p_devon'], 'Dominant sweep'],
    [2, '2026-10-15', 'blue', 'red', 'normal', 1, 'p_maya', ['p_casey'], 'p_alex', ['p_devon'], 'Maya steals on 2nd team'],
    [2, '2026-10-15', 'red', 'blue', 'normal', 2, 'p_devon', ['p_jordan'], 'p_sam', ['p_maya'], 'Clutch 4-clue by Sam'],
    [2, '2026-10-15', 'blue', 'blue', 'assassin', 4, 'p_riley', ['p_casey'], 'p_alex', ['p_sam'], 'Risky stretch clue backfired'],

    [3, '2026-10-22', 'red', 'red', 'normal', 2, 'p_maya', ['p_alex'], 'p_jordan', ['p_riley'], 'Fast 3-turn game'],
    [3, '2026-10-22', 'blue', 'blue', 'normal', 2, 'p_casey', ['p_devon'], 'p_alex', ['p_maya'], 'Classic Alex+Maya chemistry'],
    [3, '2026-10-22', 'red', 'red', 'normal', 1, 'p_sam', ['p_riley', 'p_devon'], 'p_casey', ['p_jordan', 'p_maya'], 'Narrow win'],
    [3, '2026-10-22', 'blue', 'red', 'assassin', 2, 'p_jordan', ['p_alex'], 'p_devon', ['p_riley'], 'Blue hit assassin with 1 left'],

    [4, '2026-10-29', 'red', 'blue', 'normal', 2, 'p_devon', ['p_casey'], 'p_maya', ['p_sam'], 'Blue controlled tempo'],
    [4, '2026-10-29', 'blue', 'red', 'normal', 3, 'p_alex', ['p_riley'], 'p_jordan', ['p_casey'], 'Big 4-word link'],
    [4, '2026-10-29', 'red', 'red', 'normal', 1, 'p_maya', ['p_sam', 'p_devon'], 'p_alex', ['p_jordan', 'p_riley'], 'Nail-biter'],
    [4, '2026-10-29', 'blue', 'blue', 'normal', 2, 'p_casey', ['p_riley'], 'p_sam', ['p_alex'], 'Sam + Alex shutout'],

    [5, '2026-11-05', 'red', 'red', 'normal', 3, 'p_alex', ['p_maya'], 'p_devon', ['p_casey'], 'Unstoppable duo'],
    [5, '2026-11-05', 'blue', 'blue', 'normal', 1, 'p_jordan', ['p_sam'], 'p_maya', ['p_riley'], 'Maya reads the board'],
    [5, '2026-11-05', 'red', 'blue', 'assassin', 5, 'p_casey', ['p_devon'], 'p_sam', ['p_jordan'], 'Turn 2 assassin'],
    [5, '2026-11-05', 'blue', 'red', 'normal', 2, 'p_riley', ['p_alex', 'p_maya'], 'p_jordan', ['p_sam', 'p_devon'], 'Strong operative carry'],

    [6, '2026-11-12', 'red', 'blue', 'normal', 1, 'p_sam', ['p_casey'], 'p_alex', ['p_riley'], 'Alex sneaks it out'],
    [6, '2026-11-12', 'blue', 'red', 'normal', 2, 'p_maya', ['p_jordan'], 'p_casey', ['p_devon'], 'Upset win for Jordan'],
    [6, '2026-11-12', 'red', 'red', 'normal', 2, 'p_alex', ['p_sam', 'p_casey'], 'p_maya', ['p_devon', 'p_riley'], 'Heavyweight spymaster duel'],
    [6, '2026-11-12', 'blue', 'blue', 'normal', 3, 'p_devon', ['p_jordan'], 'p_riley', ['p_maya'], 'Riley masterclass'],

    [7, '2026-11-19', 'red', 'red', 'normal', 2, 'p_maya', ['p_alex'], 'p_sam', ['p_devon'], 'Week 7 opener'],
    [7, '2026-11-19', 'blue', 'red', 'normal', 1, 'p_jordan', ['p_riley'], 'p_alex', ['p_casey'], 'Jordan upset'],
    [7, '2026-11-19', 'red', 'blue', 'normal', 2, 'p_riley', ['p_devon'], 'p_maya', ['p_sam'], 'Clean blue sweep'],
    [7, '2026-11-19', 'blue', 'blue', 'assassin', 3, 'p_casey', ['p_jordan'], 'p_alex', ['p_maya', 'p_riley'], 'Red risked it all on 3-clue'],
  ];

  const matches = rawMatches.map((m, idx) => ({
    id: `m_seed_${String(idx + 1).padStart(3, '0')}`,
    week: m[0],
    date: m[1],
    startingTeam: m[2],
    winner: m[3],
    winType: m[4],
    cardsRemaining: m[5],
    redSpymaster: m[6],
    redOperatives: m[7],
    blueSpymaster: m[8],
    blueOperatives: m[9],
    notes: m[10],
    createdAt: 1760000000000 + idx * 60000,
  }));

  return { players, matches };
}