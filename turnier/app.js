(function () {
  const KEY = 'proclubs-turnier';
  const leer = () => ({ teams: [], gruppen: null, ko: null, opt: { anzahl: 2, weiter: 2, rueck: false, platz3: true } });
  let daten = laden();
  let ansicht = 'teams';
  let eaSpiele = [];
  let turnierSpiele = new Set();

  function laden() {
    try { return Object.assign(leer(), JSON.parse(localStorage.getItem(KEY))); }
    catch (e) { return leer(); }
  }
  const speichern = () => localStorage.setItem(KEY, JSON.stringify(daten));

  const main = document.querySelector('main');
  const nav = document.querySelector('nav');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const name = id => esc((daten.teams.find(t => t.id === id) || { name: '?' }).name);
  const buchstabe = i => String.fromCharCode(65 + i);
  const imTurnier = id => daten.gruppen && daten.gruppen.some(g => g.teams.includes(id));

  function render() {
    turnierSpiele = Auto.anwenden(daten, eaSpiele);
    nav.innerHTML = [['teams','Teams'], ['gruppen','Gruppen'], ['ko','K.-o.-Runde'], ['stats','Statistik'], ['daten','Daten']]
      .map(([k, t]) => `<button data-nav="${k}" class="${k === ansicht ? 'aktiv' : ''}">${t}</button>`).join('');
    main.innerHTML = { teams: vTeams, gruppen: vGruppen, ko: vKo, stats: vStats, daten: vDaten }[ansicht]();
  }

  function vTeams() {
    return `<div class="karte"><h2>Team anlegen</h2>
      <form id="neu" class="zeile">
        <input name="name" placeholder="Teamname" required maxlength="40">
        <input name="clubId" placeholder="Club-ID (EA)" inputmode="numeric" pattern="[0-9]*">
        <button class="haupt">Hinzufügen</button>
      </form></div>
      <div class="karte"><h2>Teams (${daten.teams.length})</h2>
      ${daten.teams.length ? `<table><tr><th class="name">Name</th><th>Club-ID</th><th></th></tr>
        ${daten.teams.map(t => `<tr><td class="name">${esc(t.name)}</td><td>${esc(t.clubId || '–')}</td>
          <td><button class="klein" data-edit="${t.id}">Ändern</button> <button class="klein" data-del="${t.id}">Löschen</button></td></tr>`).join('')}
      </table>` : '<p class="grau">Noch keine Teams.</p>'}</div>`;
  }

  const tor = (art, wert, extra) =>
    `<input type="number" min="0" max="99" class="tor" data-art="${art}" ${extra} data-key="${art}|${extra}" value="${wert === null || wert === undefined ? '' : wert}">`;

  function vGruppen() {
    const o = daten.opt;
    const setup = `<div class="karte"><h2>${daten.gruppen ? 'Neu auslosen' : 'Turnier auslosen'}</h2>
      <div class="zeile">
        <label>Gruppen <input type="number" class="tor" min="1" max="16" data-opt="anzahl" value="${o.anzahl}"></label>
        <label>Weiter je Gruppe <input type="number" class="tor" min="1" max="8" data-opt="weiter" value="${o.weiter}"></label>
        <label><input type="checkbox" data-opt="rueck" ${o.rueck ? 'checked' : ''}> Hin- und Rückspiel</label>
        <label><input type="checkbox" data-opt="platz3" ${o.platz3 ? 'checked' : ''}> Spiel um Platz 3</label>
        <button class="haupt" data-aktion="auslosen">Auslosen</button>
      </div></div>`;
    if (!daten.gruppen) return setup + '<p class="grau">Lege zuerst Teams an und lose dann aus.</p>';

    const gruppen = daten.gruppen.map((g, gi) => {
      const tab = Logik.tabelle(g.teams, g.spiele);
      let tag = 0;
      return `<div class="karte"><h2>Gruppe ${buchstabe(gi)}</h2>
        <table><tr><th>#</th><th class="name">Team</th><th>Sp</th><th>S</th><th>U</th><th>N</th><th>Tore</th><th>Diff</th><th>Pkt</th></tr>
        ${tab.map((z, i) => `<tr class="${i < o.weiter ? 'weiter' : ''}"><td>${i + 1}</td><td class="name">${name(z.id)}</td><td>${z.sp}</td><td>${z.s}</td><td>${z.u}</td><td>${z.n}</td><td>${z.tore}:${z.gegen}</td><td>${z.tore - z.gegen}</td><td><b>${z.pkt}</b></td></tr>`).join('')}
        </table>
        ${g.spiele.map((s, si) => {
          const kopf = s.tag !== tag ? `<h3>Spieltag ${tag = s.tag}</h3>` : '';
          return `${kopf}<div class="spiel"><span class="heim">${name(s.heim)}</span>
            <span>${tor('th', s.th, `data-g="${gi}" data-s="${si}"`)} : ${tor('tg', s.tg, `data-g="${gi}" data-s="${si}"`)}</span>
            <span>${name(s.gast)}</span></div>`;
        }).join('')}
      </div>`;
    }).join('');
    return `<div class="raster">${gruppen}</div><br>${setup}`;
  }

  function vKo() {
    if (!daten.gruppen) return '<p class="grau">Erst im Reiter „Gruppen“ auslosen.</p>';
    if (!daten.ko) {
      const offen = daten.gruppen.reduce((n, g) => n + g.spiele.filter(s => !Logik.gespielt(s)).length, 0);
      return `<div class="karte"><h2>K.-o.-Runde</h2>
        <p class="grau">${offen ? `Noch ${offen} Gruppenspiele offen.` : 'Alle Gruppenspiele sind eingetragen.'}</p>
        <button class="haupt" data-aktion="ko" ${offen ? 'disabled' : ''}>K.-o.-Runde erstellen</button></div>`;
    }
    const baum = Logik.koBaum(daten.ko, daten.opt.platz3);
    const titel = n => ({ 1: 'Finale', 2: 'Halbfinale', 4: 'Viertelfinale', 8: 'Achtelfinale' }[n] || `Runde der letzten ${n * 2}`);
    const partie = m => {
      const beide = m.a && m.b, e = m.e || {};
      const remis = m.e && e.th !== null && e.th === e.tg;
      const w = beide ? Logik.sieger(m.e) : null;
      const seite = (id, t, p) => `<div class="seite ${w && w === id ? 'sieger' : ''}">
        <span>${id ? name(id) : `<span class="grau">${id === null ? 'Freilos' : 'offen'}</span>`}</span>
        ${beide ? `<span>${remis ? `<span class="grau">n.E.</span> ${tor(p, e[p], `data-k="${m.key}"`)} ` : ''}${tor(t, e[t], `data-k="${m.key}"`)}</span>` : ''}</div>`;
      return `<div class="partie">${seite(m.a, 'th', 'ph')}${seite(m.b, 'tg', 'pg')}</div>`;
    };
    const finale = baum.runden[baum.runden.length - 1][0];
    return `${finale.sieger ? `<div class="karte"><h2>🏆 Turniersieger: ${name(finale.sieger)}</h2></div>` : ''}
      <div class="baum">${baum.runden.map(r => `<div class="runde"><h3>${titel(r.length)}</h3>${r.map(partie).join('')}</div>`).join('')}
      ${baum.dritter ? `<div class="runde"><h3>Spiel um Platz 3</h3>${partie(baum.dritter)}</div>` : ''}</div>
      <p><button data-aktion="koWeg">K.-o.-Runde zurücksetzen</button></p>`;
  }

  function vStats() {
    const liste = Auto.spielerStatistik(eaSpiele, turnierSpiele);
    if (!liste.length) return '<p class="grau">Noch keine Spiele von EA zugeordnet.</p>';
    const verein = c => esc((daten.teams.find(t => String(t.clubId) === c) || { name: c }).name);
    return `<div class="karte"><h2>Spieler (${turnierSpiele.size} Spiele)</h2><table>
      <tr><th class="name">Spieler</th><th class="name">Team</th><th>Sp</th><th>Tore</th><th>Vorl.</th><th>Ø Note</th><th>Pass %</th><th>Zweik.</th><th>Paraden</th><th>Rot</th><th>MVP</th></tr>
      ${liste.map(p => `<tr><td class="name">${esc(p.name)}</td><td class="name">${verein(p.club)}</td><td>${p.sp}</td><td><b>${p.tore}</b></td><td>${p.vorlagen}</td><td>${p.note.toFixed(1)}</td><td>${p.passversuche ? Math.round(100 * p.paesse / p.passversuche) : '–'}</td><td>${p.zweikaempfe}</td><td>${p.paraden}</td><td>${p.rot}</td><td>${p.mvp}</td></tr>`).join('')}
      </table></div>`;
  }

  function vDaten() {
    return `<div class="karte"><h2>Sichern &amp; Laden</h2>
      <p class="grau">Alles wird nur in diesem Browser gespeichert. Zum Sichern oder Umziehen die Datei exportieren.</p>
      <div class="zeile"><button data-aktion="export">Exportieren</button>
      <label>Importieren: <input type="file" id="import" accept=".json"></label></div>
      <button data-aktion="alles">Alles löschen</button></div>
      <div class="karte"><h2>Automatische Ergebnisse (EA)</h2>
      <p class="grau">Nach dem Auslosen exportieren und die Datei im GitHub-Projekt als <b>turnier/data/turnier.json</b> hochladen.
      Danach werden Freundschaftsspiele zwischen den Teams automatisch abgeholt. Geladene Spiele: ${eaSpiele.length}</p></div>`;
  }

  function auslosen() {
    const { anzahl, weiter, rueck } = daten.opt;
    if (daten.teams.length < Math.max(2, anzahl * 2)) return alert(`Für ${anzahl} Gruppe(n) brauchst du mindestens ${Math.max(2, anzahl * 2)} Teams.`);
    if (weiter > Math.floor(daten.teams.length / anzahl)) return alert('So viele Teams können nicht aus jeder Gruppe weiterkommen.');
    if (anzahl * weiter < 2) return alert('Für die K.-o.-Runde müssen mindestens 2 Teams weiterkommen.');
    if (daten.gruppen && !confirm('Alle bisherigen Ergebnisse gehen verloren. Neu auslosen?')) return;
    const ids = daten.teams.map(t => t.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    daten.gruppen = Array.from({ length: anzahl }, (_, g) => {
      const teams = ids.filter((_, i) => i % anzahl === g);
      return { teams, spiele: Logik.spielplan(teams, rueck) };
    });
    daten.ko = null;
    daten.start = Math.floor(Date.now() / 1000);
  }

  function koErstellen() {
    const q = daten.gruppen.flatMap((g, gi) =>
      Logik.tabelle(g.teams, g.spiele).slice(0, daten.opt.weiter).map((z, i) => ({ id: z.id, gruppe: gi, platz: i })));
    daten.ko = { paare: Logik.koPaare(q), results: {} };
  }

  nav.addEventListener('click', e => {
    if (e.target.dataset.nav) { ansicht = e.target.dataset.nav; render(); }
  });

  main.addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target, n = f.name && f.elements.namedItem('name').value.trim();
    const clubId = f.elements.namedItem('clubId').value.trim();
    if (!n) return;
    if (daten.teams.some(t => t.name.toLowerCase() === n.toLowerCase())) return alert('Den Teamnamen gibt es schon.');
    daten.teams.push({ id: 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: n, clubId });
    speichern(); render();
    main.querySelector('[name=name]').focus();
  });

  main.addEventListener('click', e => {
    const d = e.target.dataset;
    if (d.del) {
      if (imTurnier(d.del)) return alert('Das Team ist im laufenden Turnier. Erst neu auslosen oder alles löschen.');
      if (!confirm('Team löschen?')) return;
      daten.teams = daten.teams.filter(t => t.id !== d.del);
    } else if (d.edit) {
      const t = daten.teams.find(t => t.id === d.edit);
      const n = prompt('Teamname', t.name);
      if (n === null) return;
      const c = prompt('Club-ID', t.clubId);
      t.name = n.trim() || t.name;
      if (c !== null) t.clubId = c.trim();
    } else if (d.aktion === 'auslosen') auslosen();
    else if (d.aktion === 'ko') koErstellen();
    else if (d.aktion === 'koWeg') { if (!confirm('K.-o.-Ergebnisse löschen?')) return; daten.ko = null; }
    else if (d.aktion === 'alles') {
      if (!confirm('Wirklich alle Teams und Ergebnisse löschen?')) return;
      daten = leer();
    } else if (d.aktion === 'export') {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(daten, null, 2)], { type: 'application/json' }));
      a.download = 'turnier.json';
      a.click();
      return;
    } else return;
    speichern(); render();
  });

  main.addEventListener('change', e => {
    const el = e.target, d = el.dataset;
    if (el.id === 'import') {
      el.files[0].text().then(txt => {
        const neu = JSON.parse(txt);
        if (!Array.isArray(neu.teams)) throw new Error();
        if (!confirm('Aktuellen Stand durch die Datei ersetzen?')) return;
        daten = Object.assign(leer(), neu);
        speichern(); ansicht = 'teams'; render();
      }).catch(() => alert('Die Datei ist kein gültiger Turnier-Export.'));
      return;
    }
    const zahl = el.value === '' ? null : Math.max(0, Math.floor(Number(el.value)));
    if (d.opt) {
      daten.opt[d.opt] = el.type === 'checkbox' ? el.checked : Math.max(1, zahl || 1);
    } else if (d.g !== undefined) {
      if (daten.ko && !confirm('Die K.-o.-Runde wird dadurch zurückgesetzt. Ergebnis ändern?')) return render();
      daten.ko = null;
      daten.gruppen[d.g].spiele[d.s][d.art] = zahl;
      delete daten.gruppen[d.g].spiele[d.s].matchId;
    } else if (d.k !== undefined) {
      const baum = Logik.koBaum(daten.ko, daten.opt.platz3);
      const m = baum.runden.flat().concat(baum.dritter || []).find(m => m.key === d.k);
      const erg = daten.ko.results[d.k] = m.e || { a: m.a, b: m.b, th: null, tg: null, ph: null, pg: null };
      erg[d.art] = zahl;
      if (d.art === 'th' || d.art === 'tg') delete erg.matchId;
      if (erg.th !== erg.tg) erg.ph = erg.pg = null;
    } else return;
    speichern();
    // Erst nach dem Fokuswechsel neu zeichnen, damit Tab/Antippen erhalten bleibt
    setTimeout(() => {
      const key = document.activeElement && document.activeElement.dataset.key;
      const y = window.scrollY;
      render();
      window.scrollTo(0, y);
      if (key) { const f = [...main.querySelectorAll('[data-key]')].find(x => x.dataset.key === key); if (f) f.focus(); }
    });
  });

  // Veröffentlichten Stand und abgeholte EA-Spiele laden (geht nicht beim Öffnen als lokale Datei)
  const holen = datei => fetch('data/' + datei, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
  async function nachladen() {
    const [stand, spiele] = await Promise.all([holen('turnier.json'), holen('spiele.json')]);
    // Zuschauer ohne eigenen Stand sehen das veröffentlichte Turnier
    if (stand && !localStorage.getItem(KEY)) daten = Object.assign(leer(), stand);
    if (spiele) eaSpiele = spiele;
    if (!/^(INPUT|SELECT)$/.test(document.activeElement.tagName)) render();
  }
  render();
  nachladen();
  setInterval(nachladen, 60000);
})();
