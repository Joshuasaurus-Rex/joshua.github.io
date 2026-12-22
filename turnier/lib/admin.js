// Adminbereich mit Login
const crypto = require('crypto');
const { html, seite, datum } = require('./html.js');
const ea = require('./ea.js');
const sync = require('./sync.js');
const { laden, spielplanErzeugen, koErzeugen } = require('./turnier.js');

const { OFFENES_ENDE } = require('../config.js');
const sitzungen = new Map();
const DAUER = 7 * 24 * 3600 * 1000;

const hash = (pw, salz) => crypto.scryptSync(pw, salz, 32).toString('hex');
const passwortEintrag = db => db.prepare("SELECT wert FROM einstellung WHERE name = 'passwort'").get();
function passwortSetzen(db, pw) {
  const salz = crypto.randomBytes(16).toString('hex');
  db.prepare("INSERT OR REPLACE INTO einstellung VALUES ('passwort', ?)").run(salz + ':' + hash(pw, salz));
}
function passwortPruefen(db, pw) {
  const [salz, soll] = passwortEintrag(db).wert.split(':');
  return crypto.timingSafeEqual(Buffer.from(hash(pw, salz)), Buffer.from(soll));
}

const token = req => (/(?:^|;\s*)sitzung=([a-f0-9]+)/.exec(req.headers.cookie || '') || [])[1];
const angemeldet = req => sitzungen.get(token(req)) > Date.now();
const lokal = req => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);

// <input type="datetime-local"> in Ortszeit des Servers
const zuFeld = s => {
  if (!s || s === OFFENES_ENDE) return '';
  const d = new Date(s * 1000);
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const ausFeld = v => v ? Math.floor(new Date(v).getTime() / 1000) || null : null;
const ganz = (v, sonst = null) => v === undefined || v === '' || !Number.isFinite(Number(v)) ? sonst : Math.max(0, Math.floor(Number(v)));

const knopf = (aktion, text, felder = {}, frage) => html`<form method="post" action="${aktion}" class="inline">
  ${Object.entries(felder).map(([n, v]) => html`<input type="hidden" name="${n}" value="${v}">`)}
  <button class="klein"${frage ? html` onclick="return confirm('${frage}')"` : ''}>${text}</button></form>`;

const turnierFelder = t => html`
  <label>Name <input name="name" required maxlength="60" value="${t.name}"></label>
  <label>Start <input type="datetime-local" name="start" required value="${zuFeld(t.start)}"></label>
  <label>Ende (leer = offen) <input type="datetime-local" name="ende" value="${zuFeld(t.ende)}"></label>
  <label>Weiter je Gruppe <input type="number" name="weiter" min="1" max="16" class="tor" value="${t.weiter}"></label>
  <label><input type="checkbox" name="rueck" ${t.rueck ? 'checked' : ''}> Hin- und Rückspiel</label>
  <label><input type="checkbox" name="ko" ${t.ko ? 'checked' : ''}> mit K.-o.-Runde</label>
  <label><input type="checkbox" name="platz3" ${t.platz3 ? 'checked' : ''}> Spiel um Platz 3</label>`;

function turnierWerte(f) {
  const start = ausFeld(f.start), ende = f.ende ? ausFeld(f.ende) : OFFENES_ENDE;
  if (!f.name.trim() || !start || !ende || ende <= start) throw new Error('Bitte Name und Start angeben. Ein Ende muss nach dem Start liegen.');
  return [f.name.trim(), start, ende, ganz(f.weiter, 2) || 1, f.rueck ? 1 : 0, f.ko ? 1 : 0, f.platz3 ? 1 : 0];
}

function uebersicht(db) {
  const liste = db.prepare('SELECT * FROM turnier ORDER BY start DESC').all();
  const jetzt = Math.floor(Date.now() / 1000);
  const s = sync.status;
  return html`<div class="karte"><h2>EA-Abfrage</h2>
    <p class="grau">Zuletzt: ${s.zuletzt ? datum(s.zuletzt) : 'noch nie'} · neue Spiele: ${s.neu}</p>
    ${s.fehler.map(f => html`<p class="fehler">${f}</p>`)}${knopf('/admin/abfragen', 'Jetzt abfragen')} ${knopf('/admin/abmelden', 'Abmelden')}</div>
    ${liste.map(t => html`<div class="karte"><h2><a href="/admin/t/${t.id}">${t.name}</a></h2></div>`)}
    <div class="karte"><h2>Neues Turnier</h2><form method="post" action="/admin/turnier" class="zeile">
      ${turnierFelder({ name: '', start: jetzt, ende: OFFENES_ENDE, weiter: 2, ko: 1, platz3: 1 })}<button class="haupt">Anlegen</button></form></div>`;
}

function ergebnisFormular(id, a, ko, spiele) {
  const ziel = `/admin/t/${id}/ergebnis`;
  const passend = spiele.filter(s => s.clubs.includes(a.heim) && s.clubs.includes(a.gast));
  const feld = (n, v) => html`<input type="number" min="0" max="99" class="tor" name="${n}" value="${v}">`;
  return html`<form method="post" action="${ziel}" class="zeile">
    <input type="hidden" name="${ko ? 'key' : 'ansetzung'}" value="${ko ? a.ko_key : a.id}">
    <label>Korrektur ${feld('th', a.hand ? a.th : '')} : ${feld('tg', a.hand ? a.tg : '')}</label>
    ${ko ? html`<label>n.E. ${feld('ph', a.ph)} : ${feld('pg', a.pg)}</label>` : ''}
    <label>von <input type="datetime-local" name="von" value="${zuFeld(a.von)}"></label>
    <label>bis <input type="datetime-local" name="bis" value="${zuFeld(a.bis)}"></label>
    ${passend.length ? html`<label>EA-Spiel <select name="match"><option value="">automatisch</option>
      ${passend.map(s => html`<option value="${s.id}" ${a.match_id === s.id ? 'selected' : ''}>${datum(s.zeit)}</option>`)}</select></label>` : ''}
    <button class="klein">Speichern</button></form>`;
}

function turnierSeite(db, id) {
  const t = laden(db, id);
  if (!t) return null;
  const basis = `/admin/t/${t.id}`;
  const buchstabe = nr => String.fromCharCode(65 + nr);
  const gruppenWahl = (name, wahl) => html`<select name="${name}">${Array.from({ length: 16 }, (_, i) => html`<option value="${i}" ${i === wahl ? 'selected' : ''}>Gruppe ${buchstabe(i)}</option>`)}</select>`;
  const zeile = (a, ko) => html`<details><summary>${t.name(a.heim)} – ${t.name(a.gast)}
      <b>${a.th === null ? '– : –' : `${a.th}:${a.tg}`}</b> ${a.hand ? html`<span class="marke">korrigiert</span>` : ''}</summary>
      ${ergebnisFormular(t.id, a, ko, t.spiele)}
      ${ko ? '' : knopf(`${basis}/ansetzung-weg`, 'Ansetzung löschen', { ansetzung: a.id }, 'Ansetzung löschen?')}</details>`;
  const wahl = name => html`<select name="${name}">${t.teams.map(x => html`<option value="${x.club}">${x.name}</option>`)}</select>`;

  return html`<div class="karte"><h2>Einstellungen</h2>
      <form method="post" action="${basis}/aendern" class="zeile">${turnierFelder({ ...t, name: t.titel, ko: t.koAn })}<button class="haupt">Speichern</button></form>
      <p><a href="/t/${t.id}">Zur öffentlichen Seite</a></p>${knopf(`${basis}/loeschen`, 'Turnier löschen', {}, 'Turnier wirklich löschen?')}</div>

    <div class="karte"><h2>Clubs (${t.teams.length})</h2>
      ${t.teams.map(x => html`<form method="post" action="${basis}/club" class="zeile"><input type="hidden" name="club" value="${x.club}">
        <input name="name" value="${x.name}" required> <span class="grau">ID ${x.club}</span> ${gruppenWahl('gruppe', x.gruppe)}
        <button class="klein">Speichern</button><button class="klein" name="weg" value="1">Entfernen</button></form>`)}
      <h3>Club hinzufügen</h3>
      <form method="post" action="${basis}/club-neu" class="zeile"><input name="club" placeholder="Club-ID" inputmode="numeric" pattern="[0-9]+" required>
        <input name="name" placeholder="Name (leer = von EA)">${gruppenWahl('gruppe', 0)}<button class="haupt">Hinzufügen</button></form>
      <form method="get" action="${basis}" class="zeile"><input name="suche" placeholder="Clubname bei EA suchen" required maxlength="32"><button>Suchen</button></form></div>

    <div class="karte"><h2>Gruppenspiele</h2>
      ${knopf(`${basis}/spielplan`, 'Spielplan neu erzeugen', {}, 'Ansetzungen, Korrekturen und K.-o.-Runde werden ersetzt. Weiter?')}
      <form method="post" action="${basis}/auslosen" class="inline"><input type="number" name="anzahl" min="1" max="16" class="tor" value="${t.gruppen.length || 1}">
        <button class="klein" onclick="return confirm('Clubs neu auf die Gruppen verteilen und Spielplan erzeugen?')">Gruppen auslosen</button></form>
      ${t.gruppen.map(g => html`${t.gruppen.length > 1 ? html`<h3>Gruppe ${buchstabe(g.nr)}</h3>` : ''}${g.spiele.map(a => html`<small class="grau">Spieltag ${a.tag}</small>${zeile(a, false)}`)}`)}
      ${t.teams.length > 1 ? html`<h3>Einzelne Ansetzung</h3><form method="post" action="${basis}/ansetzung-neu" class="zeile">
        ${wahl('heim')} gegen ${wahl('gast')}<label>Spieltag <input type="number" name="tag" min="1" value="1" class="tor"></label><button>Anlegen</button></form>` : ''}</div>

    ${t.koAn && t.teams.length ? html`<div class="karte"><h2>K.-o.-Runde</h2>
      ${t.ko_paare ? knopf(`${basis}/ko-weg`, 'K.-o.-Runde zurücksetzen', {}, 'K.-o.-Runde löschen?') : knopf(`${basis}/ko-neu`, 'K.-o.-Runde erstellen')}
      ${t.ko ? Object.values(t.ko.info).map(a => zeile(a, true)) : ''}</div>` : ''}

    <div class="karte"><h2>Gefundene EA-Spiele</h2>
      ${t.spiele.length ? t.spiele.slice().reverse().map(s => html`<div class="zeile">
        <a href="/t/${t.id}/spiel/${s.id}">${datum(s.zeit)}: ${t.name(s.clubs[0])} ${s.tore[s.clubs[0]]}:${s.tore[s.clubs[1]]} ${t.name(s.clubs[1])}</a>
        ${s.zaehlt ? html`<span class="marke">gewertet</span>` : html`<span class="marke">nicht gewertet</span>`}
        ${s.zaehlt ? knopf(`${basis}/spiel`, 'Ausschließen', { match: s.id, status: 'ausschliessen' }) : knopf(`${basis}/spiel`, 'Werten', { match: s.id, status: 'werten' })}
        ${s.status ? knopf(`${basis}/spiel`, 'Automatik', { match: s.id, status: '' }) : ''}</div>`) : html`<p class="grau">Noch keine Spiele im Zeitraum.</p>`}</div>`;
}

// Führt eine Aktion aus dem Turnier-Formular aus
async function aktion(db, id, name, f) {
  const lauf = (sql, ...w) => db.prepare(sql).run(...w);
  const clubDa = c => db.prepare('SELECT 1 FROM teilnehmer WHERE turnier = ? AND club = ?').get(id, c);
  switch (name) {
    case 'aendern':
      lauf('UPDATE turnier SET name=?, start=?, ende=?, weiter=?, rueck=?, ko=?, platz3=? WHERE id=?', ...turnierWerte(f), id);
      break;
    case 'loeschen': lauf('DELETE FROM turnier WHERE id = ?', id); return '/admin';
    case 'club-neu': {
      if (!/^\d+$/.test(f.club)) throw new Error('Die Club-ID besteht nur aus Ziffern.');
      if (clubDa(f.club)) throw new Error('Der Club ist schon dabei.');
      let clubName = (f.name || '').trim();
      if (!clubName) {
        const info = await ea.info(f.club).catch(() => null);
        if (!info || !info.name) throw new Error('EA hat keinen Namen geliefert. Bitte selbst eintragen.');
        clubName = info.name;
      }
      lauf('INSERT INTO teilnehmer VALUES (?, ?, ?, ?)', id, f.club, clubName, ganz(f.gruppe, 0));
      break;
    }
    case 'club':
      if (f.weg) {
        if (db.prepare('SELECT 1 FROM ansetzung WHERE turnier = ? AND (heim = ? OR gast = ?)').get(id, f.club, f.club))
          throw new Error('Der Club steht im Spielplan. Erst die Ansetzungen löschen.');
        lauf('DELETE FROM teilnehmer WHERE turnier = ? AND club = ?', id, f.club);
      } else lauf('UPDATE teilnehmer SET name = ?, gruppe = ? WHERE turnier = ? AND club = ?', f.name.trim() || f.club, ganz(f.gruppe, 0), id, f.club);
      break;
    case 'auslosen': {
      const teams = db.prepare('SELECT club, gruppe FROM teilnehmer WHERE turnier = ?').all(id);
      const gruppen = new Set(teams.map(x => x.gruppe)).size;
      const anzahl = Math.max(1, ganz(f.anzahl, gruppen) || 1);
      for (let i = teams.length - 1; i > 0; i--) {
        const j = crypto.randomInt(i + 1);
        [teams[i], teams[j]] = [teams[j], teams[i]];
      }
      teams.forEach((x, i) => lauf('UPDATE teilnehmer SET gruppe = ? WHERE turnier = ? AND club = ?', i % anzahl, id, x.club));
      spielplanErzeugen(db, id);
      break;
    }
    case 'spielplan': spielplanErzeugen(db, id); break;
    case 'ansetzung-neu': {
      if (f.heim === f.gast || !clubDa(f.heim) || !clubDa(f.gast)) throw new Error('Bitte zwei verschiedene Clubs wählen.');
      const g = db.prepare('SELECT gruppe FROM teilnehmer WHERE turnier = ? AND club = ?').get(id, f.heim).gruppe;
      lauf('INSERT INTO ansetzung (turnier, gruppe, tag, heim, gast) VALUES (?, ?, ?, ?, ?)', id, g, ganz(f.tag, 1) || 1, f.heim, f.gast);
      break;
    }
    case 'ansetzung-weg': lauf('DELETE FROM ansetzung WHERE id = ? AND turnier = ?', ganz(f.ansetzung), id); break;
    case 'ergebnis': {
      let th = ganz(f.th), tg = ganz(f.tg);
      if ((th === null) !== (tg === null)) throw new Error('Bitte beide Tore eintragen oder beide leer lassen.');
      const werte = [th, tg, ganz(f.ph), ganz(f.pg), ausFeld(f.von), ausFeld(f.bis), f.match || null];
      let reihe = ganz(f.ansetzung);
      if (f.key) {
        const t = laden(db, id);
        const z = t.ko && t.ko.info[f.key];
        if (!z) throw new Error('Diese K.-o.-Partie steht noch nicht fest.');
        lauf('DELETE FROM ansetzung WHERE turnier = ? AND ko_key = ?', id, f.key);
        reihe = Number(lauf('INSERT INTO ansetzung (turnier, ko_key, heim, gast) VALUES (?, ?, ?, ?)', id, f.key, z.heim, z.gast).lastInsertRowid);
      }
      lauf('UPDATE ansetzung SET th=?, tg=?, ph=?, pg=?, von=?, bis=?, match_id=? WHERE id=? AND turnier=?', ...werte, reihe, id);
      break;
    }
    case 'ko-neu': koErzeugen(db, id); break;
    case 'ko-weg':
      lauf('UPDATE turnier SET ko_paare = NULL, ko_seit = NULL WHERE id = ?', id);
      lauf('DELETE FROM ansetzung WHERE turnier = ? AND ko_key IS NOT NULL', id);
      break;
    case 'spiel':
      lauf('UPDATE spiel SET status = ? WHERE match_id = ?', ['werten', 'ausschliessen'].includes(f.status) ? f.status : null, f.match);
      break;
    default: throw new Error('Unbekannte Aktion.');
  }
  return `/admin/t/${id}`;
}

async function sucheSeite(db, id, begriff) {
  let treffer;
  try { treffer = await ea.suche(begriff.slice(0, 32)); }
  catch (e) { return html`<p class="fehler">Suche fehlgeschlagen: ${e.message}</p>`; }
  return html`<div class="karte"><h2>Treffer für „${begriff}“</h2>${treffer.length ? treffer.map(c => {
    const name = (c.clubInfo && c.clubInfo.name) || c.clubName;
    return html`<div class="zeile"><span>${name} <span class="grau">ID ${c.clubId}</span></span>
      ${knopf(`/admin/t/${id}/club-neu`, 'Hinzufügen', { club: c.clubId, name, gruppe: 0 })}</div>`;
  }) : html`<p class="grau">Nichts gefunden.</p>`}</div>`;
}

// Gibt { status, html } oder { status: 303, ziel, cookie } zurück
async function admin(db, req, url, f) {
  const antwort = (inhalt, meldung, titel = 'Admin', status = 200) => ({ status, html: seite({ titel, inhalt, meldung }) });
  const zu = (ziel, cookie) => ({ status: 303, ziel, cookie });
  const pfad = url.pathname;
  const meldung = url.searchParams.get('fehler');

  if (!passwortEintrag(db)) {
    if (!lokal(req)) return antwort('', 'Das erste Passwort kann nur direkt am Server-Rechner vergeben werden.', 'Admin', 403);
    if (f && pfad === '/admin/einrichten' && (f.passwort || '').length >= 8) { passwortSetzen(db, f.passwort); return zu('/admin'); }
    return antwort(html`<div class="karte"><h2>Admin-Passwort festlegen</h2><form method="post" action="/admin/einrichten" class="zeile">
      <input type="password" name="passwort" minlength="8" required placeholder="mindestens 8 Zeichen"><button class="haupt">Speichern</button></form></div>`);
  }

  if (!angemeldet(req)) {
    if (f && pfad === '/admin/anmelden') {
      await new Promise(r => setTimeout(r, 500)); // bremst das Durchprobieren
      if (!passwortPruefen(db, f.passwort || '')) return zu('/admin?fehler=' + encodeURIComponent('Falsches Passwort.'));
      const neu = crypto.randomBytes(32).toString('hex');
      sitzungen.set(neu, Date.now() + DAUER);
      return zu('/admin', `sitzung=${neu}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${DAUER / 1000}`);
    }
    return antwort(html`<div class="karte"><h2>Anmelden</h2><form method="post" action="/admin/anmelden" class="zeile">
      <input type="password" name="passwort" required placeholder="Passwort"><button class="haupt">Anmelden</button></form></div>`, meldung);
  }

  const m = /^\/admin\/t\/(\d+)(?:\/([\w-]+))?$/.exec(pfad);
  if (f) {
    try {
      if (pfad === '/admin/abmelden') { sitzungen.delete(token(req)); return zu('/', 'sitzung=; Path=/; Max-Age=0'); }
      if (pfad === '/admin/abfragen') { await sync.durchlauf(db); return zu('/admin'); }
      if (pfad === '/admin/turnier') {
        const r = db.prepare('INSERT INTO turnier (name, start, ende, weiter, rueck, ko, platz3) VALUES (?, ?, ?, ?, ?, ?, ?)').run(...turnierWerte(f));
        return zu('/admin/t/' + r.lastInsertRowid);
      }
      if (m && m[2]) return zu(await aktion(db, Number(m[1]), m[2], f));
    } catch (e) {
      return zu((m ? '/admin/t/' + m[1] : '/admin') + '?fehler=' + encodeURIComponent(e.message));
    }
  }
  if (pfad === '/admin') return antwort(uebersicht(db), meldung);
  if (m && !m[2]) {
    const inhalt = turnierSeite(db, Number(m[1]));
    if (inhalt) {
      const begriff = url.searchParams.get('suche');
      return antwort(html`${begriff ? await sucheSeite(db, Number(m[1]), begriff) : ''}${inhalt}`, meldung, 'Turnier verwalten');
    }
  }
  return antwort('', 'Seite nicht gefunden.', 'Admin', 404);
}

module.exports = { admin, passwortSetzen };
