// Startet die Seite mit Beispieldaten in einer eigenen Datenbank (data/demo.db). Fragt EA nicht ab.
const fs = require('fs');
const path = require('path');
const config = require('./config.js');
const { oeffnen, spieleSpeichern } = require('./lib/db.js');
const { spielplanErzeugen } = require('./lib/turnier.js');
const { spiel } = require('./testdaten.js');
const { bauen } = require('./server.js');

const datei = path.join(__dirname, 'data', 'demo.db');
fs.rmSync(datei, { force: true });
const db = oeffnen(datei);
const jetzt = Math.floor(Date.now() / 1000);
const namen = { 101: 'FC Nordkurve', 102: 'Ruhrpott United', 103: 'Kickers 04', 104: 'Real Kreisliga',
  105: 'Borussia Bildschirm', 106: 'Dynamo Controller', 107: 'SC Abseits', 108: 'Blutgrätsche 09' };

db.prepare('INSERT INTO turnier (id, name, start, ende) VALUES (1, ?, ?, ?)').run('Demo-Cup', jetzt - 7 * 86400, jetzt + 7 * 86400);
Object.entries(namen).forEach(([id, n], i) => db.prepare('INSERT INTO teilnehmer VALUES (1, ?, ?, ?)').run(id, n, i % 2));
spielplanErzeugen(db, 1);
const spiele = db.prepare('SELECT * FROM ansetzung ORDER BY tag, id').all().slice(0, 9).map((a, i) =>
  spiel({ id: 'demo' + i, zeit: jetzt - 6 * 86400 + i * 3600, heim: a.heim, gast: a.gast, th: (i * 5) % 4, tg: (i * 3) % 3, namen }));
spiele.push(spiel({ id: 'demo-abbruch', zeit: jetzt - 3600, heim: '101', gast: '103', th: 0, tg: 0, sekunden: 240, namen }));
spieleSpeichern(db, spiele, 'friendlyMatch');

bauen(db).listen(config.PORT, config.HOST, () => console.log(`Demo läuft: http://localhost:${config.PORT}`));
