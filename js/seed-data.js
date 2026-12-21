export function createSampleSeason() {
  const players = [
    'Hitler',
    'tanner',
    'Brendawg',
    'RWord69',
    'Jensen Huang',
    'BusyBusyBoy',
    'Fbomb247',
    'BenNickTanner gf',
  ];

  const raw = [
    { id: 'g01', session: 'Week 1', date: '2026-10-08', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 3, redSpy: 'Hitler', redOps: ['Brendawg', 'tanner'], blueSpy: 'RWord69', blueOps: ['Jensen Huang', 'BusyBusyBoy'], note: 'Hitler linked 3 words with "ORBIT 3" on Turn 1.' },
    { id: 'g02', session: 'Week 1', date: '2026-10-08', startingTeam: 'Blue', winner: 'Blue', winType: 'Opponent Hit Assassin', cardsRemaining: 4, redSpy: 'RWord69', redOps: ['Fbomb247', 'Hitler'], blueSpy: 'tanner', blueOps: ['Brendawg', 'BenNickTanner gf'], note: 'Space 4 -> hit Assassin on Saturn.' },
    { id: 'g03', session: 'Week 1', date: '2026-10-08', startingTeam: 'Red', winner: 'Blue', winType: 'Cleared Board', cardsRemaining: 1, redSpy: 'Jensen Huang', redOps: ['BusyBusyBoy', 'RWord69'], blueSpy: 'Hitler', blueOps: ['Brendawg', 'Fbomb247'], note: 'Brendawg clutched the final word on a 1-card endgame.' },
    { id: 'g04', session: 'Week 1', date: '2026-10-08', startingTeam: 'Blue', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'Hitler', redOps: ['Brendawg', 'BenNickTanner gf'], blueSpy: 'BusyBusyBoy', blueOps: ['tanner', 'RWord69'], note: 'Hitler + Brendawg undefeated start.' },

    { id: 'g05', session: 'Week 2', date: '2026-10-15', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 4, redSpy: 'Hitler', redOps: ['Brendawg', 'Jensen Huang'], blueSpy: 'Fbomb247', blueOps: ['RWord69', 'BusyBusyBoy'], note: 'MONARCH 4 swept half the board.' },
    { id: 'g06', session: 'Week 2', date: '2026-10-15', startingTeam: 'Blue', winner: 'Blue', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'BusyBusyBoy', redOps: ['Hitler', 'RWord69'], blueSpy: 'tanner', blueOps: ['Brendawg', 'BenNickTanner gf'], note: 'Hitler overthought a 2-clue as Operative.' },
    { id: 'g07', session: 'Week 2', date: '2026-10-15', startingTeam: 'Red', winner: 'Blue', winType: 'Opponent Hit Assassin', cardsRemaining: 3, redSpy: 'RWord69', redOps: ['Jensen Huang', 'Fbomb247'], blueSpy: 'BenNickTanner gf', blueOps: ['tanner', 'BusyBusyBoy'], note: 'RWord69 gave "NIGHT 3", Jensen Huang picked SHADOW (Assassin).' },
    { id: 'g08', session: 'Week 2', date: '2026-10-15', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 1, redSpy: 'tanner', redOps: ['Brendawg', 'Fbomb247'], blueSpy: 'Jensen Huang', blueOps: ['Hitler', 'BenNickTanner gf'], note: 'Nail-biter down to 1 card each.' },

    { id: 'g09', session: 'Week 3', date: '2026-10-22', startingTeam: 'Blue', winner: 'Blue', winType: 'Cleared Board', cardsRemaining: 3, redSpy: 'Fbomb247', redOps: ['RWord69', 'BusyBusyBoy'], blueSpy: 'Hitler', blueOps: ['Brendawg', 'BenNickTanner gf'], note: 'Blue opened with a clean 4-card sweep.' },
    { id: 'g10', session: 'Week 3', date: '2026-10-22', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'Hitler', redOps: ['Brendawg', 'RWord69'], blueSpy: 'Jensen Huang', blueOps: ['tanner', 'Fbomb247'], note: 'Hitler carried RWord69 to a clean win.' },
    { id: 'g11', session: 'Week 3', date: '2026-10-22', startingTeam: 'Blue', winner: 'Red', winType: 'Accidental Assist', cardsRemaining: 1, redSpy: 'BenNickTanner gf', redOps: ['tanner', 'BusyBusyBoy'], blueSpy: 'RWord69', blueOps: ['Hitler', 'Jensen Huang'], note: 'Blue guessed Red’s final word "BANK" by mistake.' },
    { id: 'g12', session: 'Week 3', date: '2026-10-22', startingTeam: 'Red', winner: 'Blue', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'Jensen Huang', redOps: ['Hitler', 'Fbomb247'], blueSpy: 'tanner', blueOps: ['Brendawg', 'BusyBusyBoy'], note: 'tanner + Brendawg clinical 3-turn finish.' },

    { id: 'g13', session: 'Week 4', date: '2026-10-29', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 5, redSpy: 'Hitler', redOps: ['Brendawg', 'tanner'], blueSpy: 'RWord69', blueOps: ['Fbomb247', 'BusyBusyBoy'], note: 'Blowout! 5 cards left on Blue.' },
    { id: 'g14', session: 'Week 4', date: '2026-10-29', startingTeam: 'Blue', winner: 'Blue', winType: 'Opponent Hit Assassin', cardsRemaining: 3, redSpy: 'RWord69', redOps: ['Hitler', 'Jensen Huang'], blueSpy: 'BusyBusyBoy', blueOps: ['Brendawg', 'BenNickTanner gf'], note: 'Halloween game: "GHOST 2" hit Assassin PHANTOM.' },
    { id: 'g15', session: 'Week 4', date: '2026-10-29', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'tanner', redOps: ['BenNickTanner gf', 'Jensen Huang'], blueSpy: 'Fbomb247', blueOps: ['Hitler', 'RWord69'], note: 'BenNickTanner gf nailed a 3-word comeback turn.' },
    { id: 'g16', session: 'Week 4', date: '2026-10-29', startingTeam: 'Blue', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 1, redSpy: 'Hitler', redOps: ['BusyBusyBoy', 'BenNickTanner gf'], blueSpy: 'Jensen Huang', blueOps: ['Brendawg', 'tanner'], note: 'Hitler won even without Brendawg!' },

    { id: 'g17', session: 'Week 5', date: '2026-11-05', startingTeam: 'Red', winner: 'Blue', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'Fbomb247', redOps: ['Hitler', 'RWord69'], blueSpy: 'tanner', blueOps: ['Brendawg', 'Jensen Huang'], note: 'Fbomb247 struggled to connect 2-word clues.' },
    { id: 'g18', session: 'Week 5', date: '2026-11-05', startingTeam: 'Blue', winner: 'Blue', winType: 'Cleared Board', cardsRemaining: 4, redSpy: 'BusyBusyBoy', redOps: ['RWord69', 'Jensen Huang'], blueSpy: 'Hitler', blueOps: ['Brendawg', 'BenNickTanner gf'], note: 'Hitler + Brendawg + BenNickTanner gf unstoppable trio.' },
    { id: 'g19', session: 'Week 5', date: '2026-11-05', startingTeam: 'Red', winner: 'Red', winType: 'Opponent Hit Assassin', cardsRemaining: 2, redSpy: 'Jensen Huang', redOps: ['tanner', 'Brendawg'], blueSpy: 'RWord69', blueOps: ['Fbomb247', 'BusyBusyBoy'], note: 'RWord69 struck again on "VENOM 2".' },
    { id: 'g20', session: 'Week 5', date: '2026-11-05', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 3, redSpy: 'Hitler', redOps: ['BenNickTanner gf', 'Fbomb247'], blueSpy: 'Jensen Huang', blueOps: ['tanner', 'BusyBusyBoy'], note: 'Clean Spymaster masterclass.' },

    { id: 'g21', session: 'Week 6', date: '2026-11-12', startingTeam: 'Blue', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'tanner', redOps: ['Brendawg', 'BenNickTanner gf'], blueSpy: 'Fbomb247', blueOps: ['Hitler', 'Jensen Huang'], note: 'Brendawg + BenNickTanner gf telepathy on "CELL 3".' },
    { id: 'g22', session: 'Week 6', date: '2026-11-12', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 3, redSpy: 'Hitler', redOps: ['Brendawg', 'BusyBusyBoy'], blueSpy: 'Jensen Huang', blueOps: ['RWord69', 'tanner'], note: 'Hitler stays #1 Spymaster.' },
    { id: 'g23', session: 'Week 6', date: '2026-11-12', startingTeam: 'Blue', winner: 'Blue', winType: 'Accidental Assist', cardsRemaining: 1, redSpy: 'RWord69', redOps: ['Hitler', 'Fbomb247'], blueSpy: 'BusyBusyBoy', blueOps: ['BenNickTanner gf', 'Jensen Huang'], note: 'Hitler tapped Blue’s last word "SPRING".' },
    { id: 'g24', session: 'Week 6', date: '2026-11-12', startingTeam: 'Red', winner: 'Blue', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'Jensen Huang', redOps: ['RWord69', 'BusyBusyBoy'], blueSpy: 'tanner', blueOps: ['Brendawg', 'Fbomb247'], note: 'tanner 3-0 on the night.' },

    { id: 'g25', session: 'Week 7', date: '2026-11-19', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 4, redSpy: 'Hitler', redOps: ['Brendawg', 'Jensen Huang'], blueSpy: 'BusyBusyBoy', blueOps: ['RWord69', 'Fbomb247'], note: 'Fastest game of November (11 mins).' },
    { id: 'g26', session: 'Week 7', date: '2026-11-19', startingTeam: 'Blue', winner: 'Blue', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'BenNickTanner gf', redOps: ['Hitler', 'RWord69'], blueSpy: 'tanner', blueOps: ['Brendawg', 'BusyBusyBoy'], note: 'tanner + Brendawg still scorching hot.' },
    { id: 'g27', session: 'Week 7', date: '2026-11-19', startingTeam: 'Red', winner: 'Blue', winType: 'Opponent Hit Assassin', cardsRemaining: 3, redSpy: 'RWord69', redOps: ['Fbomb247', 'Jensen Huang'], blueSpy: 'Hitler', blueOps: ['BenNickTanner gf', 'BusyBusyBoy'], note: 'RWord69’s 4th Assassin loss of the season.' },
    { id: 'g28', session: 'Week 7', date: '2026-11-19', startingTeam: 'Blue', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 1, redSpy: 'Fbomb247', redOps: ['Brendawg', 'tanner'], blueSpy: 'Jensen Huang', blueOps: ['Hitler', 'BenNickTanner gf'], note: 'Huge upset! Fbomb247 gets a W as Spymaster.' },

    { id: 'g29', session: 'Week 8', date: '2026-11-26', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 3, redSpy: 'Hitler', redOps: ['Brendawg', 'BenNickTanner gf'], blueSpy: 'tanner', blueOps: ['Jensen Huang', 'Fbomb247'], note: 'Thanksgiving Eve opener.' },
    { id: 'g30', session: 'Week 8', date: '2026-11-26', startingTeam: 'Blue', winner: 'Blue', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'BusyBusyBoy', redOps: ['Hitler', 'RWord69'], blueSpy: 'Jensen Huang', blueOps: ['Brendawg', 'tanner'], note: 'Jensen Huang + Brendawg + tanner clutched the endgame.' },
    { id: 'g31', session: 'Week 8', date: '2026-11-26', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'tanner', redOps: ['BenNickTanner gf', 'BusyBusyBoy'], blueSpy: 'RWord69', blueOps: ['Hitler', 'Fbomb247'], note: 'BenNickTanner gf guessed 4 in a row on Turn 2.' },
    { id: 'g32', session: 'Week 8', date: '2026-11-26', startingTeam: 'Blue', winner: 'Blue', winType: 'Cleared Board', cardsRemaining: 3, redSpy: 'Jensen Huang', redOps: ['RWord69', 'Fbomb247'], blueSpy: 'Hitler', blueOps: ['Brendawg', 'BenNickTanner gf'], note: 'Season finale: Hitler + Brendawg finish 10-1 together.' },
  ];

  const playerNames = {
    Hitler: 'Alex',
    tanner: 'Tanner',
    Brendawg: 'Brendan',
    RWord69: 'Ryan',
    'Jensen Huang': 'Jensen',
    BusyBusyBoy: 'Chris',
    Fbomb247: 'Frank',
    'BenNickTanner gf': 'Taylor',
  };

  const matches = raw.map((m, idx) => ({
    ...m,
    createdAt: 1760000000000 + idx * 60000,
  }));

  return { players, playerNames, matches };
}
