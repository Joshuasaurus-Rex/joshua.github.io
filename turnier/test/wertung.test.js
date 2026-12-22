const test = require('node:test');
const assert = require('node:assert');
const { bewerten, gelbeKarten } = require('../lib/wertung.js');
const { spiel } = require('../testdaten.js');

const basis = { id: 1, zeit: 1000, heim: '1', gast: '2' };

test('SCORE hat Vorrang vor clubs.goals', () => {
  const s = spiel({ ...basis, th: 2, tg: 1, clubTore: { 1: 3, 2: 0 } });
  assert.deepStrictEqual(bewerten(s).tore, { 1: 2, 2: 1 });
});

test('ohne SCORE zählen goals', () => {
  const s = spiel({ ...basis, th: 2, tg: 1, clubTore: { 1: 3, 2: 0 } });
  for (const c of Object.values(s.players)) for (const p of Object.values(c)) delete p.SCORE;
  assert.deepStrictEqual(bewerten(s).tore, { 1: 3, 2: 0 });
});

test('frühes 0:0 wird nicht gewertet, ab 900 Sekunden ist es ein Unentschieden', () => {
  assert.strictEqual(bewerten(spiel({ ...basis, th: 0, tg: 0, sekunden: 899 })).nichtGewertet, true);
  assert.strictEqual(bewerten(spiel({ ...basis, th: 0, tg: 0, sekunden: 900 })).nichtGewertet, false);
  assert.strictEqual(bewerten(spiel({ ...basis, th: 1, tg: 0, sekunden: 100 })).nichtGewertet, false);
});

test('winnerByDnf: zählt mit dem SCORE-Ergebnis und wird als Abbruch markiert', () => {
  const b = bewerten(spiel({ ...basis, th: 1, tg: 0, sekunden: 600, dnf: '1', clubTore: { 1: 3, 2: 0 } }));
  assert.strictEqual(b.abbruch, true);
  assert.strictEqual(b.nichtGewertet, false);
  assert.deepStrictEqual(b.tore, { 1: 1, 2: 0 });
});

test('Gelbe Karten: IDs 95 und 213 über alle vier Felder', () => {
  assert.strictEqual(gelbeKarten({
    match_event_aggregate_0: '95:1,12:4', match_event_aggregate_1: '213:2',
    match_event_aggregate_2: 'kaputt,95:,:3,95:x,95:1:2', match_event_aggregate_3: ' 95 : 1 ',
  }), 4);
  assert.strictEqual(gelbeKarten({}), 0);
});

test('Gelbe Karten: IDs sind änderbar', () => {
  assert.strictEqual(gelbeKarten({ match_event_aggregate_0: '7:2,95:1' }, [7]), 2);
});
