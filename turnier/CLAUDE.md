# Pro-Clubs-Turnier

Antworte auf Deutsch und einfach erklärt.

Lokale Website für EA SPORTS FC 27 Pro Clubs: Node (>= 22.13) ohne Zusatzpakete,
SQLite über `node:sqlite`, HTML wird auf dem Server erzeugt. Details in README.md.

- Start: `node server.js`, Demo: `node demo.js`, Tests: `npm test`, EA prüfen: `node ea-pruefen.mjs`
- `lib/wertung.js` Wertungsregeln und Karten, `lib/turnier.js` Zuordnung/Tabellen,
  `lib/logik.js` Spielplan und K.-o.-Baum, `lib/admin.js` Adminbereich, `lib/seiten.js` öffentliche Seiten
- EA nur vom Server aus abfragen (`lib/ea.js`), nie aus dem Browser. EA liefert nur 10 Spiele je Typ.
- Turnierspiele sind friendlyMatch zwischen zwei Teilnehmern.
- `data/` enthält die Datenbank und gehört nicht ins Git.

Wertung: `SCORE` des ersten Spielers vor `clubs.goals`; 0:0 unter 900 Sekunden wird nicht gewertet;
`winnerByDnf` = Abbruch, zählt trotzdem; Gelb = Ereignis-IDs 95 + 213 (in config.js).

Offen: ein komplettes Turnier mit echten EA-Spielen wurde noch nicht durchgespielt.
