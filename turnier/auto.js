// Ordnet EA-Spiele dem Spielplan zu und rechnet Spielerstatistiken (ohne DOM).
(function (global) {
  const L = typeof require !== 'undefined' ? require('./logik.js') : global.Logik;

  // Füllt nur leere Ergebnisse; von Hand eingetragene bleiben stehen.
  // Gibt die IDs aller Spiele zurück, die zum Turnier gehören.
  function anwenden(daten, spiele) {
    const benutzt = new Set();
    if (!daten.gruppen) return benutzt;
    const club = id => String((daten.teams.find(t => t.id === id) || {}).clubId || '');
    const frei = spiele.filter(s => s.zeit >= (daten.start || 0)).sort((a, b) => a.zeit - b.zeit);
    const ko = daten.ko ? Object.values(daten.ko.results) : [];
    for (const m of daten.gruppen.flatMap(g => g.spiele).concat(ko)) if (m.matchId) benutzt.add(m.matchId);

    const suche = (a, b) => {
      const ca = club(a), cb = club(b);
      const s = ca && cb && ca !== cb && frei.find(s => !benutzt.has(s.matchId) && ca in s.tore && cb in s.tore);
      if (!s) return null;
      benutzt.add(s.matchId);
      return { matchId: s.matchId, th: s.tore[ca], tg: s.tore[cb] };
    };

    for (const g of daten.gruppen) {
      for (const m of g.spiele) {
        if (m.th === null && m.tg === null) Object.assign(m, suche(m.heim, m.gast));
      }
    }
    if (!daten.ko) return benutzt;

    // Nach jedem Treffer neu aufbauen, weil dadurch die nächste Runde feststehen kann
    for (let geaendert = true; geaendert;) {
      geaendert = false;
      const baum = L.koBaum(daten.ko, daten.opt.platz3);
      for (const m of baum.runden.flat().concat(baum.dritter || [])) {
        if (!m.a || !m.b || (m.e && (m.e.th !== null || m.e.tg !== null))) continue;
        const treffer = suche(m.a, m.b);
        if (!treffer) continue;
        daten.ko.results[m.key] = { a: m.a, b: m.b, ph: null, pg: null, ...treffer };
        geaendert = true;
        break;
      }
    }
    return benutzt;
  }

  function spielerStatistik(spiele, ids) {
    const s = new Map();
    for (const spiel of spiele.filter(x => ids.has(x.matchId))) {
      for (const p of spiel.spieler) {
        const key = p.club + '|' + p.name;
        const z = s.get(key) || { club: p.club, name: p.name, sp: 0, note: 0, tore: 0, vorlagen: 0, paesse: 0, passversuche: 0, zweikaempfe: 0, paraden: 0, rot: 0, mvp: 0 };
        z.sp++;
        for (const f of ['note', 'tore', 'vorlagen', 'paesse', 'passversuche', 'zweikaempfe', 'paraden', 'rot', 'mvp']) z[f] += p[f];
        s.set(key, z);
      }
    }
    return [...s.values()]
      .map(z => ({ ...z, note: z.note / z.sp }))
      .sort((a, b) => b.tore - a.tore || b.vorlagen - a.vorlagen || b.note - a.note);
  }

  const api = { anwenden, spielerStatistik };
  if (typeof module !== 'undefined') module.exports = api; else global.Auto = api;
})(this);
