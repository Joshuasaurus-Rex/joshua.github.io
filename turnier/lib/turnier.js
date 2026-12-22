// Baut aus der Datenbank den Stand eines Turniers: Zuordnung der Spiele, Tabellen, KO-Baum, Statistik.
const L = require('./logik.js');
const { bewerten, spielerwerte } = require('./wertung.js');

function laden(db, id) {
  const t = db.prepare('SELECT * FROM turnier WHERE id = ?').get(id);
  if (!t) return null;
  const teams = db.prepare('SELECT club, name, gruppe FROM teilnehmer WHERE turnier = ? ORDER BY rowid').all(id);
  const dabei = new Set(teams.map(x => x.club));
  const reihen = db.prepare('SELECT * FROM ansetzung WHERE turnier = ? ORDER BY tag, id').all(id);

  // Turnierspiele: Freundschaftsspiel zwischen zwei Teilnehmern im Zeitraum
  const spiele = db.prepare(`SELECT * FROM spiel WHERE art = 'friendlyMatch' AND zeit BETWEEN ? AND ? ORDER BY zeit`)
    .all(t.start, t.ende)
    .map(r => {
      const daten = JSON.parse(r.daten);
      const b = bewerten(daten);
      const zaehlt = r.status === 'werten' || (r.status !== 'ausschliessen' && !b.nichtGewertet);
      return { id: r.match_id, zeit: r.zeit, status: r.status, daten, clubs: Object.keys(daten.clubs), ...b, zaehlt };
    })
    .filter(s => s.clubs.length === 2 && s.clubs.every(c => dabei.has(c)));
  const nachId = new Map(spiele.map(s => [s.id, s]));
  const benutzt = new Set(reihen.map(a => a.match_id).filter(Boolean));

  // Ordnet einer Ansetzung das erste passende, gewertete Spiel zu
  function zuordnen(a, heim, gast, ab) {
    const passt = s => s.clubs.includes(heim) && s.clubs.includes(gast);
    let s = a.match_id ? nachId.get(a.match_id) : undefined;
    if (s && !(passt(s) && s.zaehlt)) s = undefined;
    if (!s) {
      s = spiele.find(x => x.zaehlt && !benutzt.has(x.id) && passt(x)
        && x.zeit >= (a.von ?? ab) && x.zeit <= (a.bis ?? t.ende));
      if (s) benutzt.add(s.id);
    }
    if (s) s.ansetzung = a.id ?? a.ko_key;
    const hand = a.th !== null && a.th !== undefined && a.tg !== null;
    return {
      ...a, heim, gast, spiel: s || null, hand,
      th: hand ? a.th : s ? s.tore[heim] : null,
      tg: hand ? a.tg : s ? s.tore[gast] : null,
    };
  }

  const gruppenspiele = reihen.filter(a => a.ko_key === null).map(a => zuordnen(a, a.heim, a.gast, t.start));
  const nummern = [...new Set(teams.map(x => x.gruppe))].sort((a, b) => a - b);
  const gruppen = nummern.map(nr => {
    const ids = teams.filter(x => x.gruppe === nr).map(x => x.club);
    const eigene = gruppenspiele.filter(a => a.gruppe === nr);
    return { nr, spiele: eigene, tabelle: L.tabelle(ids, eigene) };
  });

  let ko = null;
  if (t.ko && t.ko_paare) {
    const zeilen = new Map(reihen.filter(a => a.ko_key !== null).map(a => [a.ko_key, a]));
    const results = {};
    const info = {};
    const stand = { paare: JSON.parse(t.ko_paare), results };
    // Nach jedem Treffer neu aufbauen, weil dadurch die nächste Runde feststehen kann
    for (let weiter = true; weiter;) {
      weiter = false;
      const baum = L.koBaum(stand, t.platz3);
      for (const m of baum.runden.flat().concat(baum.dritter || [])) {
        if (!m.a || !m.b || info[m.key]) continue;
        const zeile = zeilen.get(m.key) || { ko_key: m.key, th: null, tg: null, ph: null, pg: null, von: null, bis: null, match_id: null };
        // Handkorrekturen gelten nur, solange die Paarung dieselbe ist
        const gueltig = !zeile.heim || (zeile.heim === m.a && zeile.gast === m.b);
        const z = zuordnen(gueltig ? zeile : { ...zeile, th: null, tg: null, ph: null, pg: null, match_id: null }, m.a, m.b, t.ko_seit || t.start);
        info[m.key] = z;
        results[m.key] = { a: m.a, b: m.b, th: z.th, tg: z.tg, ph: z.ph, pg: z.pg };
        weiter = true;
        break;
      }
    }
    ko = { ...L.koBaum(stand, t.platz3), info };
  }

  // Spiele zwischen Teilnehmern, die nicht zählen, werden nur angezeigt
  const nichtGewertet = spiele.filter(s => !s.zaehlt);
  const gewertet = spiele.filter(s => s.zaehlt && s.ansetzung !== undefined);
  const name = club => (teams.find(x => x.club === club) || { name: club || '?' }).name;
  return { ...t, koAn: t.ko, titel: t.name, teams, name, gruppen, ko, spiele, gewertet, nichtGewertet };
}

function statistik(stand) {
  const summe = new Map();
  const felder = ['note', 'tore', 'vorlagen', 'gelb', 'rot', 'mvp', 'paraden'];
  for (const spiel of stand.gewertet) {
    for (const club of spiel.clubs) {
      for (const p of spielerwerte(spiel.daten, club)) {
        const key = club + '|' + p.id;
        const z = summe.get(key) || { club, id: p.id, name: p.name, sp: 0, ...Object.fromEntries(felder.map(f => [f, 0])) };
        z.sp++;
        for (const f of felder) z[f] += p[f];
        summe.set(key, z);
      }
    }
  }
  return [...summe.values()].map(z => ({ ...z, note: z.note / z.sp }));
}

// Legt den Gruppenspielplan neu an
function spielplanErzeugen(db, id) {
  const t = db.prepare('SELECT * FROM turnier WHERE id = ?').get(id);
  const teams = db.prepare('SELECT club, gruppe FROM teilnehmer WHERE turnier = ? ORDER BY rowid').all(id);
  db.prepare('DELETE FROM ansetzung WHERE turnier = ?').run(id);
  db.prepare('UPDATE turnier SET ko_paare = NULL, ko_seit = NULL WHERE id = ?').run(id);
  const neu = db.prepare('INSERT INTO ansetzung (turnier, gruppe, tag, heim, gast) VALUES (?, ?, ?, ?, ?)');
  for (const nr of new Set(teams.map(x => x.gruppe))) {
    const ids = teams.filter(x => x.gruppe === nr).map(x => x.club);
    for (const s of L.spielplan(ids, !!t.rueck)) neu.run(id, nr, s.tag, s.heim, s.gast);
  }
}

function koErzeugen(db, id, jetzt = Math.floor(Date.now() / 1000)) {
  const stand = laden(db, id);
  if (!stand.ko && !stand.teams.length) throw new Error('Keine Teilnehmer.');
  const offen = stand.gruppen.flatMap(g => g.spiele).filter(s => !L.gespielt(s)).length;
  if (offen) throw new Error(`Noch ${offen} Gruppenspiele ohne Ergebnis.`);
  const q = stand.gruppen.flatMap((g, gi) => g.tabelle.slice(0, stand.weiter).map((z, i) => ({ id: z.id, gruppe: gi, platz: i })));
  if (q.length < 2) throw new Error('Für die K.-o.-Runde braucht es mindestens 2 Teams.');
  db.prepare('DELETE FROM ansetzung WHERE turnier = ? AND ko_key IS NOT NULL').run(id);
  // Nur Spiele nach dem letzten Gruppenspiel zählen für die K.-o.-Runde
  const letztes = Math.max(0, ...stand.gewertet.map(s => s.zeit + 1));
  db.prepare('UPDATE turnier SET ko_paare = ?, ko_seit = ? WHERE id = ?')
    .run(JSON.stringify(L.koPaare(q)), letztes || jetzt, id);
}

module.exports = { laden, statistik, spielplanErzeugen, koErzeugen };
