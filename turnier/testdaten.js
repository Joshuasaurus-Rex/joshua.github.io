// Erzeugt Spiele im EA-Format für Demo und Tests
function spiel({ id, zeit, heim, gast, th, tg, sekunden = 5400, dnf, clubTore, namen = {} }) {
  const spieler = (club, tore) => Object.fromEntries(['goalkeeper', 'defender', 'midfielder', 'forward'].map((pos, i) => [club + i, {
    playername: `${namen[club] || 'Club ' + club} Spieler ${i + 1}`, pos, rating: String(6 + i / 2),
    goals: String(pos === 'forward' ? tore : 0), assists: String(pos === 'midfielder' ? tore : 0), shots: String(tore + i),
    passesmade: '12', passattempts: '15', tacklesmade: '3', tackleattempts: '5', saves: pos === 'goalkeeper' ? '4' : '0',
    goalsconceded: '0', mom: pos === 'forward' && tore > 0 ? '1' : '0', redcards: '0',
    secondsPlayed: String(sekunden), SCORE: String(tore),
    match_event_aggregate_0: pos === 'defender' ? '95:1,12:3' : '', match_event_aggregate_1: '', match_event_aggregate_2: '', match_event_aggregate_3: '',
  }]));
  const club = (c, eigene, fremde) => ({
    goals: String(clubTore ? clubTore[c] : eigene), goalsAgainst: String(clubTore ? Object.values(clubTore)[c === heim ? 1 : 0] : fremde),
    result: '0', winnerByDnf: dnf === c ? '1' : '0', matchType: '5', details: { name: namen[c] || 'Club ' + c, clubId: Number(c) },
  });
  return {
    matchId: String(id), timestamp: zeit,
    clubs: { [heim]: club(heim, th, tg), [gast]: club(gast, tg, th) },
    players: { [heim]: spieler(heim, th), [gast]: spieler(gast, tg) },
    aggregate: {},
  };
}
module.exports = { spiel };
