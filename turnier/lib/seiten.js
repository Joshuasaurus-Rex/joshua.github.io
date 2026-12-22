// Öffentliche Seiten
const { html, seite, datum } = require('./html.js');
const { laden, statistik } = require('./turnier.js');
const { sieger } = require('./logik.js');
const { spielerwerte } = require('./wertung.js');

const buchstabe = i => String.fromCharCode(65 + i);
const rundenName = n => ({ 1: 'Finale', 2: 'Halbfinale', 4: 'Viertelfinale', 8: 'Achtelfinale' }[n] || `Runde der letzten ${n * 2}`);
const clubLink = (t, c) => c ? html`<a href="/t/${t.id}/club/${c}">${t.name(c)}</a>` : html`<span class="grau">offen</span>`;

function ergebnis(t, a) {
  if (!a || a.th === null) return html`<span class="stand">– : –</span>`;
  const text = `${a.th} : ${a.tg}${a.ph !== null && a.ph !== undefined && a.th === a.tg ? ` (${a.ph}:${a.pg} n.E.)` : ''}`;
  return a.spiel
    ? html`<a class="stand" href="/t/${t.id}/spiel/${a.spiel.id}">${text}</a>`
    : html`<span class="stand">${text}</span>`;
}
const marken = a => html`${a.spiel && a.spiel.abbruch ? html`<span class="marke">Abbruch</span>` : ''}${a.hand ? html`<span class="marke">korrigiert</span>` : ''}`;
const paarung = (t, a) => html`<div class="spiel"><span class="heim">${clubLink(t, a.heim)}</span>
  <span>${ergebnis(t, a)}</span><span>${clubLink(t, a.gast)}</span>
  <small class="grau">${a.spiel ? datum(a.spiel.zeit) : a.von || a.bis ? `${datum(a.von)} – ${datum(a.bis)}` : ''} ${marken(a)}</small></div>`;

function koRunden(t) {
  if (!t.ko) return '';
  const runden = t.ko.runden.map(r => [rundenName(r.length), r]).concat(t.ko.dritter ? [['Spiel um Platz 3', [t.ko.dritter]]] : []);
  return html`<h2>K.-o.-Runde</h2><div class="baum">${runden.map(([titel, spiele]) => html`<div class="runde"><h3>${titel}</h3>
    ${spiele.map(m => {
      const a = t.ko.info[m.key];
      const w = m.a && m.b ? sieger(m.e) : null;
      const zeile = (c, tore, p) => html`<div class="seite ${w && w === c ? 'sieger' : ''}">
        <span>${c === null ? html`<span class="grau">Freilos</span>` : clubLink(t, c)}</span>
        <span>${a && a.th !== null ? tore : ''}${a && a.th === a.tg && a.ph !== null ? ` (${p} n.E.)` : ''}</span></div>`;
      return html`<div class="partie">${zeile(m.a, a && a.th, a && a.ph)}${zeile(m.b, a && a.tg, a && a.pg)}
        ${a && a.spiel ? html`<a href="/t/${t.id}/spiel/${a.spiel.id}"><small>Details</small></a>` : ''} ${a ? marken(a) : ''}</div>`;
    })}</div>`)}</div>`;
}

function spielplan(t) {
  const tage = [...new Set(t.gruppen.flatMap(g => g.spiele.map(s => s.tag)))].sort((a, b) => a - b);
  return html`${tage.map(tag => html`<div class="karte"><h2>Spieltag ${tag}</h2>
    ${t.gruppen.map((g, gi) => html`${t.gruppen.length > 1 ? html`<h3>Gruppe ${buchstabe(gi)}</h3>` : ''}
      ${g.spiele.filter(s => s.tag === tag).map(a => paarung(t, a))}`)}</div>`)}
    ${t.ko ? html`<div class="karte">${t.ko.runden.concat(t.ko.dritter ? [[t.ko.dritter]] : []).flat().map(m => t.ko.info[m.key]).filter(Boolean).map((a, i) => html`${i === 0 ? html`<h2>K.-o.-Spiele</h2>` : ''}${paarung(t, a)}`)}</div>` : ''}
    ${!tage.length ? html`<p class="grau">Noch kein Spielplan angelegt.</p>` : ''}
    ${t.nichtGewertet.length ? html`<div class="karte"><h2>Nicht gewertet</h2>${t.nichtGewertet.map(s => html`<div class="spiel">
      <span class="heim">${clubLink(t, s.clubs[0])}</span><span><a class="stand" href="/t/${t.id}/spiel/${s.id}">${s.tore[s.clubs[0]]} : ${s.tore[s.clubs[1]]}</a></span>
      <span>${clubLink(t, s.clubs[1])}</span><small class="grau">${datum(s.zeit)} – nicht gewertet</small></div>`)}</div>` : ''}`;
}

function tabelle(t) {
  return html`<div class="raster">${t.gruppen.map((g, gi) => html`<div class="karte"><h2>${t.gruppen.length > 1 ? 'Gruppe ' + buchstabe(gi) : 'Tabelle'}</h2>
    <table><tr><th>#</th><th class="name">Club</th><th>Sp</th><th>S</th><th>U</th><th>N</th><th>Tore</th><th>Diff</th><th>Pkt</th></tr>
    ${g.tabelle.map((z, i) => html`<tr class="${t.ko && i < t.weiter ? 'weiter' : ''}"><td>${i + 1}</td><td class="name">${clubLink(t, z.id)}</td><td>${z.sp}</td><td>${z.s}</td><td>${z.u}</td><td>${z.n}</td><td>${z.tore}:${z.gegen}</td><td>${z.tore - z.gegen}</td><td><b>${z.pkt}</b></td></tr>`)}
    </table></div>`)}</div>${koRunden(t)}`;
}

const LISTEN = {
  torschuetzen: { titel: 'Torschützen', filter: p => p.tore, sort: (a, b) => b.tore - a.tore || a.sp - b.sp, spalten: [['Tore', p => p.tore]] },
  vorlagen: { titel: 'Vorlagen', filter: p => p.vorlagen, sort: (a, b) => b.vorlagen - a.vorlagen || a.sp - b.sp, spalten: [['Vorlagen', p => p.vorlagen]] },
  karten: { titel: 'Karten', filter: p => p.gelb + p.rot, sort: (a, b) => b.rot - a.rot || b.gelb - a.gelb, spalten: [['Gelb', p => p.gelb], ['Rot', p => p.rot]] },
};

function spielerTabelle(t, liste, spalten) {
  return html`<table><tr><th class="name">Spieler</th><th class="name">Club</th><th>Sp</th>${spalten.map(([n]) => html`<th>${n}</th>`)}</tr>
    ${liste.map(p => html`<tr><td class="name">${p.name}</td><td class="name">${clubLink(t, p.club)}</td><td>${p.sp}</td>${spalten.map(([, f]) => html`<td>${f(p)}</td>`)}</tr>`)}</table>`;
}

function rangliste(t, art) {
  const l = LISTEN[art];
  const liste = statistik(t).filter(l.filter).sort(l.sort);
  return html`<div class="karte"><h2>${l.titel}</h2>${liste.length ? spielerTabelle(t, liste, l.spalten) : html`<p class="grau">Noch keine Einträge.</p>`}</div>`;
}

function spielDetails(t, matchId) {
  const s = t.spiele.find(x => x.id === matchId);
  if (!s) return null;
  const [a, b] = s.clubs;
  return html`<div class="karte"><div class="spiel gross"><span class="heim">${clubLink(t, a)}</span><span class="stand">${s.tore[a]} : ${s.tore[b]}</span><span>${clubLink(t, b)}</span></div>
    <p class="grau">${datum(s.zeit)} ${s.abbruch ? html`<span class="marke">Abbruch</span>` : ''} ${s.zaehlt ? '' : html`<span class="marke">nicht gewertet</span>`}</p></div>
    ${s.clubs.map(c => html`<div class="karte"><h2>${t.name(c)}</h2><table>
      <tr><th class="name">Spieler</th><th>Pos</th><th>Note</th><th>Tore</th><th>Vorl.</th><th>Sch.</th><th>Pässe</th><th>Zweik.</th><th>Par.</th><th>Gelb</th><th>Rot</th></tr>
      ${spielerwerte(s.daten, c).sort((x, y) => y.note - x.note).map(p => html`<tr><td class="name">${p.name}${p.mvp ? ' ⭐' : ''}</td><td>${({ goalkeeper: 'TW', defender: 'AB', midfielder: 'MF', forward: 'ST' })[p.pos] || p.pos}</td><td>${p.note.toFixed(1)}</td><td>${p.tore}</td><td>${p.vorlagen}</td><td>${p.schuesse}</td><td>${p.paesse}/${p.passversuche}</td><td>${p.zweikaempfe}/${p.zweikampfversuche}</td><td>${p.paraden}</td><td>${p.gelb}</td><td>${p.rot}</td></tr>`)}
      </table></div>`)}`;
}

function clubSeite(db, t, club) {
  if (!t.teams.some(x => x.club === club)) return null;
  const alle = t.gruppen.flatMap(g => g.spiele).concat(t.ko ? Object.values(t.ko.info) : []);
  const cache = db.prepare('SELECT * FROM club_cache WHERE club = ?').get(club);
  const d = cache ? JSON.parse(cache.daten) : {};
  const spieler = statistik(t).filter(p => p.club === club).sort((a, b) => b.note - a.note);
  return html`<div class="karte"><h2>Spiele</h2>${alle.filter(a => a.heim === club || a.gast === club).map(a => paarung(t, a))}</div>
    ${spieler.length ? html`<div class="karte"><h2>Spieler im Turnier</h2>${spielerTabelle(t, spieler, [['Ø Note', p => p.note.toFixed(1)], ['Tore', p => p.tore], ['Vorl.', p => p.vorlagen], ['Gelb', p => p.gelb], ['Rot', p => p.rot]])}</div>` : ''}
    ${d.bilanz ? html`<div class="karte"><h2>Gesamtbilanz (EA)</h2><p>${d.bilanz.wins ?? '–'} Siege · ${d.bilanz.ties ?? '–'} Unentschieden · ${d.bilanz.losses ?? '–'} Niederlagen · Tore ${d.bilanz.goals ?? '–'}:${d.bilanz.goalsAgainst ?? '–'}</p></div>` : ''}
    ${d.mitglieder && d.mitglieder.length ? html`<div class="karte"><h2>Kader – Saison (EA)</h2><table><tr><th class="name">Spieler</th><th>Sp</th><th>Tore</th><th>Vorl.</th><th>Ø Note</th></tr>
      ${d.mitglieder.map(m => html`<tr><td class="name">${m.name}</td><td>${m.gamesPlayed}</td><td>${m.goals}</td><td>${m.assists}</td><td>${m.ratingAve}</td></tr>`)}</table></div>` : ''}`;
}

// Liefert die fertige Seite oder null (= nicht gefunden)
function oeffentlich(db, pfad) {
  if (pfad === '/') {
    const liste = db.prepare('SELECT * FROM turnier ORDER BY start DESC').all();
    return seite({ titel: 'Turniere', inhalt: liste.length
      ? liste.map(t => html`<div class="karte"><h2><a href="/t/${t.id}">${t.name}</a></h2><p class="grau">${datum(t.start)} – ${datum(t.ende)}</p></div>`)
      : html`<p class="grau">Noch kein Turnier angelegt. Los geht's im <a href="/admin">Adminbereich</a>.</p>` });
  }
  const m = /^\/t\/(\d+)(?:\/(tabelle|torschuetzen|vorlagen|karten|spiel|club)(?:\/([\w-]+))?)?$/.exec(pfad);
  if (!m) return null;
  const t = laden(db, Number(m[1]));
  if (!t) return null;
  const [, , teil = '', wert] = m;
  const inhalt = teil === '' ? spielplan(t) : teil === 'tabelle' ? tabelle(t) : teil === 'spiel' ? spielDetails(t, wert)
    : teil === 'club' ? clubSeite(db, t, wert) : rangliste(t, teil);
  if (!inhalt) return null;
  const nav = [['', 'Spielplan'], ['tabelle', t.ko ? 'Tabelle & K.-o.' : 'Tabelle'], ['torschuetzen', 'Torschützen'], ['vorlagen', 'Vorlagen'], ['karten', 'Karten']]
    .map(([u, text]) => [`/t/${t.id}${u ? '/' + u : ''}`, text, u === teil]);
  return seite({ titel: teil === 'club' ? `${t.name(wert)} · ${t.titel}` : t.titel, nav, inhalt, neuLaden: true });
}

module.exports = { oeffentlich };
