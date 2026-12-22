const test = require('node:test');
const assert = require('node:assert');
const { oeffnen, spieleSpeichern } = require('../lib/db.js');
const T = require('../lib/turnier.js');
const sync = require('../lib/sync.js');
const { spiel } = require('../testdaten.js');

function aufbau(start = 1000, ende = 9000) {
  const db = oeffnen(':memory:');
  db.prepare('INSERT INTO turnier (id, name, start, ende) VALUES (1, ?, ?, ?)').run('Test', start, ende);
  for (const c of ['1', '2']) db.prepare('INSERT INTO teilnehmer VALUES (1, ?, ?, 0)').run(c, 'Club ' + c);
  T.spielplanErzeugen(db, 1);
  return db;
}
const s = (id, zeit, extra = {}) => spiel({ id, zeit, heim: '1', gast: '2', th: 2, tg: 1, ...extra });

test('doppelte matchId wird nur einmal gespeichert', () => {
  const db = aufbau();
  assert.strictEqual(spieleSpeichern(db, [s('a', 2000), s('a', 2000)], 'friendlyMatch'), 1);
});

test('nur Freundschaftsspiele im Zeitraum, Abbruch belegt keine Ansetzung', () => {
  const db = aufbau();
  spieleSpeichern(db, [s('frueh', 500), s('spaet', 9500), s('abbruch', 1500, { th: 0, tg: 0, sekunden: 100 }), s('gut', 2000)], 'friendlyMatch');
  spieleSpeichern(db, [s('liga', 1200)], 'leagueMatch');
  const t = T.laden(db, 1);
  assert.strictEqual(t.gruppen[0].spiele[0].spiel.id, 'gut');
  assert.deepStrictEqual(t.nichtGewertet.map(x => x.id), ['abbruch']);
  assert.strictEqual(t.gruppen[0].tabelle[0].pkt, 3);
});

test('Admin: ausschließen und wieder werten, Korrektur hat Vorrang', () => {
  const db = aufbau();
  spieleSpeichern(db, [s('a', 2000)], 'friendlyMatch');
  db.prepare("UPDATE spiel SET status = 'ausschliessen'").run();
  assert.strictEqual(T.laden(db, 1).gruppen[0].spiele[0].th, null);
  db.prepare("UPDATE spiel SET status = 'werten'").run();
  assert.notStrictEqual(T.laden(db, 1).gruppen[0].spiele[0].th, null);
  db.prepare('UPDATE ansetzung SET th = 5, tg = 0').run();
  assert.strictEqual(T.laden(db, 1).gruppen[0].spiele[0].th, 5);
});

test('K.-o.: erst nach allen Gruppenspielen, Gruppenspiel zählt nicht doppelt', () => {
  const db = aufbau();
  assert.throws(() => T.koErzeugen(db, 1), /ohne Ergebnis/);
  spieleSpeichern(db, [s('a', 2000)], 'friendlyMatch');
  T.koErzeugen(db, 1);
  assert.strictEqual(Object.values(T.laden(db, 1).ko.info)[0].spiel, null);
  spieleSpeichern(db, [s('b', 3000)], 'friendlyMatch');
  assert.strictEqual(Object.values(T.laden(db, 1).ko.info)[0].spiel.id, 'b');
});

test('Hintergrunddienst: Fehler bei einem Club stoppt die anderen nicht', async () => {
  const jetzt = Math.floor(Date.now() / 1000);
  const db = aufbau(jetzt - 100, jetzt + 100);
  const api = {
    spiele: async id => { if (id === '1') throw new Error('Zeitüberschreitung'); return [s('a', jetzt)]; },
    gesamtbilanz: async () => null,
    mitglieder: async () => [],
  };
  const status = await sync.durchlauf(db, { api, warten: 0 });
  assert.strictEqual(status.neu, 1);
  assert.strictEqual(status.fehler.length, 1);
});
