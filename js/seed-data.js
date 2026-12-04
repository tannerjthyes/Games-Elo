export function createSampleSeason() {
  const players = ['Alex', 'Jordan', 'Maya', 'Devon', 'Sam', 'Chloe', 'Marcus', 'Priya'];

  const raw = [
    { id: 'g01', session: 'Week 1', date: '2026-10-08', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 3, redSpy: 'Alex', redOps: ['Maya', 'Jordan'], blueSpy: 'Devon', blueOps: ['Sam', 'Chloe'], note: 'Alex linked 3 words with "ORBIT 3" on Turn 1.' },
    { id: 'g02', session: 'Week 1', date: '2026-10-08', startingTeam: 'Blue', winner: 'Blue', winType: 'Opponent Hit Assassin', cardsRemaining: 4, redSpy: 'Devon', redOps: ['Marcus', 'Alex'], blueSpy: 'Jordan', blueOps: ['Maya', 'Priya'], note: 'Space 4 -> hit Assassin on Saturn.' },
    { id: 'g03', session: 'Week 1', date: '2026-10-08', startingTeam: 'Red', winner: 'Blue', winType: 'Cleared Board', cardsRemaining: 1, redSpy: 'Sam', redOps: ['Chloe', 'Devon'], blueSpy: 'Alex', blueOps: ['Maya', 'Marcus'], note: 'Maya clutched the final word on a 1-card endgame.' },
    { id: 'g04', session: 'Week 1', date: '2026-10-08', startingTeam: 'Blue', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'Alex', redOps: ['Maya', 'Priya'], blueSpy: 'Chloe', blueOps: ['Jordan', 'Devon'], note: 'Alex + Maya undefeated start.' },

    { id: 'g05', session: 'Week 2', date: '2026-10-15', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 4, redSpy: 'Alex', redOps: ['Maya', 'Sam'], blueSpy: 'Marcus', blueOps: ['Devon', 'Chloe'], note: 'MONARCH 4 swept half the board.' },
    { id: 'g06', session: 'Week 2', date: '2026-10-15', startingTeam: 'Blue', winner: 'Blue', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'Chloe', redOps: ['Alex', 'Devon'], blueSpy: 'Jordan', blueOps: ['Maya', 'Priya'], note: 'Alex overthought a 2-clue as Operative.' },
    { id: 'g07', session: 'Week 2', date: '2026-10-15', startingTeam: 'Red', winner: 'Blue', winType: 'Opponent Hit Assassin', cardsRemaining: 3, redSpy: 'Devon', redOps: ['Sam', 'Marcus'], blueSpy: 'Priya', blueOps: ['Jordan', 'Chloe'], note: 'Devon gave "NIGHT 3", Sam picked SHADOW (Assassin).' },
    { id: 'g08', session: 'Week 2', date: '2026-10-15', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 1, redSpy: 'Jordan', redOps: ['Maya', 'Marcus'], blueSpy: 'Sam', blueOps: ['Alex', 'Priya'], note: 'Nail-biter down to 1 card each.' },

    { id: 'g09', session: 'Week 3', date: '2026-10-22', startingTeam: 'Blue', winner: 'Blue', winType: 'Cleared Board', cardsRemaining: 3, redSpy: 'Marcus', redOps: ['Devon', 'Chloe'], blueSpy: 'Alex', blueOps: ['Maya', 'Priya'], note: 'Blue opened with a clean 4-card sweep.' },
    { id: 'g10', session: 'Week 3', date: '2026-10-22', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'Alex', redOps: ['Maya', 'Devon'], blueSpy: 'Sam', blueOps: ['Jordan', 'Marcus'], note: 'Alex carried Devon to a clean win.' },
    { id: 'g11', session: 'Week 3', date: '2026-10-22', startingTeam: 'Blue', winner: 'Red', winType: 'Accidental Assist', cardsRemaining: 1, redSpy: 'Priya', redOps: ['Jordan', 'Chloe'], blueSpy: 'Devon', blueOps: ['Alex', 'Sam'], note: 'Blue guessed Red’s final word "BANK" by mistake.' },
    { id: 'g12', session: 'Week 3', date: '2026-10-22', startingTeam: 'Red', winner: 'Blue', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'Sam', redOps: ['Alex', 'Marcus'], blueSpy: 'Jordan', blueOps: ['Maya', 'Chloe'], note: 'Jordan + Maya clinical 3-turn finish.' },

    { id: 'g13', session: 'Week 4', date: '2026-10-29', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 5, redSpy: 'Alex', redOps: ['Maya', 'Jordan'], blueSpy: 'Devon', blueOps: ['Marcus', 'Chloe'], note: 'Blowout! 5 cards left on Blue.' },
    { id: 'g14', session: 'Week 4', date: '2026-10-29', startingTeam: 'Blue', winner: 'Blue', winType: 'Opponent Hit Assassin', cardsRemaining: 3, redSpy: 'Devon', redOps: ['Alex', 'Sam'], blueSpy: 'Chloe', blueOps: ['Maya', 'Priya'], note: 'Halloween game: "GHOST 2" hit Assassin PHANTOM.' },
    { id: 'g15', session: 'Week 4', date: '2026-10-29', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'Jordan', redOps: ['Priya', 'Sam'], blueSpy: 'Marcus', blueOps: ['Alex', 'Devon'], note: 'Priya nailed a 3-word comeback turn.' },
    { id: 'g16', session: 'Week 4', date: '2026-10-29', startingTeam: 'Blue', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 1, redSpy: 'Alex', redOps: ['Chloe', 'Priya'], blueSpy: 'Sam', blueOps: ['Maya', 'Jordan'], note: 'Alex won even without Maya!' },

    { id: 'g17', session: 'Week 5', date: '2026-11-05', startingTeam: 'Red', winner: 'Blue', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'Marcus', redOps: ['Alex', 'Devon'], blueSpy: 'Jordan', blueOps: ['Maya', 'Sam'], note: 'Marcus struggled to connect 2-word clues.' },
    { id: 'g18', session: 'Week 5', date: '2026-11-05', startingTeam: 'Blue', winner: 'Blue', winType: 'Cleared Board', cardsRemaining: 4, redSpy: 'Chloe', redOps: ['Devon', 'Sam'], blueSpy: 'Alex', blueOps: ['Maya', 'Priya'], note: 'Alex + Maya + Priya unstoppable trio.' },
    { id: 'g19', session: 'Week 5', date: '2026-11-05', startingTeam: 'Red', winner: 'Red', winType: 'Opponent Hit Assassin', cardsRemaining: 2, redSpy: 'Sam', redOps: ['Jordan', 'Maya'], blueSpy: 'Devon', blueOps: ['Marcus', 'Chloe'], note: 'Devon struck again on "VENOM 2".' },
    { id: 'g20', session: 'Week 5', date: '2026-11-05', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 3, redSpy: 'Alex', redOps: ['Priya', 'Marcus'], blueSpy: 'Sam', blueOps: ['Jordan', 'Chloe'], note: 'Clean Spymaster masterclass.' },

    { id: 'g21', session: 'Week 6', date: '2026-11-12', startingTeam: 'Blue', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'Jordan', redOps: ['Maya', 'Priya'], blueSpy: 'Marcus', blueOps: ['Alex', 'Sam'], note: 'Maya + Priya telepathy on "CELL 3".' },
    { id: 'g22', session: 'Week 6', date: '2026-11-12', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 3, redSpy: 'Alex', redOps: ['Maya', 'Chloe'], blueSpy: 'Sam', blueOps: ['Devon', 'Jordan'], note: 'Alex stays #1 Spymaster.' },
    { id: 'g23', session: 'Week 6', date: '2026-11-12', startingTeam: 'Blue', winner: 'Blue', winType: 'Accidental Assist', cardsRemaining: 1, redSpy: 'Devon', redOps: ['Alex', 'Marcus'], blueSpy: 'Chloe', blueOps: ['Priya', 'Sam'], note: 'Alex tapped Blue’s last word "SPRING".' },
    { id: 'g24', session: 'Week 6', date: '2026-11-12', startingTeam: 'Red', winner: 'Blue', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'Sam', redOps: ['Devon', 'Chloe'], blueSpy: 'Jordan', blueOps: ['Maya', 'Marcus'], note: 'Jordan 3-0 on the night.' },

    { id: 'g25', session: 'Week 7', date: '2026-11-19', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 4, redSpy: 'Alex', redOps: ['Maya', 'Sam'], blueSpy: 'Chloe', blueOps: ['Devon', 'Marcus'], note: 'Fastest game of November (11 mins).' },
    { id: 'g26', session: 'Week 7', date: '2026-11-19', startingTeam: 'Blue', winner: 'Blue', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'Priya', redOps: ['Alex', 'Devon'], blueSpy: 'Jordan', blueOps: ['Maya', 'Chloe'], note: 'Jordan + Maya still scorching hot.' },
    { id: 'g27', session: 'Week 7', date: '2026-11-19', startingTeam: 'Red', winner: 'Blue', winType: 'Opponent Hit Assassin', cardsRemaining: 3, redSpy: 'Devon', redOps: ['Marcus', 'Sam'], blueSpy: 'Alex', blueOps: ['Priya', 'Chloe'], note: 'Devon’s 4th Assassin loss of the season.' },
    { id: 'g28', session: 'Week 7', date: '2026-11-19', startingTeam: 'Blue', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 1, redSpy: 'Marcus', redOps: ['Maya', 'Jordan'], blueSpy: 'Sam', blueOps: ['Alex', 'Priya'], note: 'Huge upset! Marcus gets a W as Spymaster.' },

    { id: 'g29', session: 'Week 8', date: '2026-11-26', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 3, redSpy: 'Alex', redOps: ['Maya', 'Priya'], blueSpy: 'Jordan', blueOps: ['Sam', 'Marcus'], note: 'Thanksgiving Eve opener.' },
    { id: 'g30', session: 'Week 8', date: '2026-11-26', startingTeam: 'Blue', winner: 'Blue', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'Chloe', redOps: ['Alex', 'Devon'], blueSpy: 'Sam', blueOps: ['Maya', 'Jordan'], note: 'Sam + Maya + Jordan clutched the endgame.' },
    { id: 'g31', session: 'Week 8', date: '2026-11-26', startingTeam: 'Red', winner: 'Red', winType: 'Cleared Board', cardsRemaining: 2, redSpy: 'Jordan', redOps: ['Priya', 'Chloe'], blueSpy: 'Devon', blueOps: ['Alex', 'Marcus'], note: 'Priya guessed 4 in a row on Turn 2.' },
    { id: 'g32', session: 'Week 8', date: '2026-11-26', startingTeam: 'Blue', winner: 'Blue', winType: 'Cleared Board', cardsRemaining: 3, redSpy: 'Sam', redOps: ['Devon', 'Marcus'], blueSpy: 'Alex', blueOps: ['Maya', 'Priya'], note: 'Season finale: Alex + Maya finish 10-1 together.' },
  ];

  const matches = raw.map((m, idx) => ({
    ...m,
    createdAt: 1760000000000 + idx * 60000,
  }));

  return { players, matches };
}