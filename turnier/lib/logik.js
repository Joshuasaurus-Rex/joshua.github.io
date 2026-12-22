// Reine Turnier-Logik (ohne DOM), läuft im Browser und in Node.
(function (global) {
  // Jeder gegen jeden (Kreisverfahren); rueckrunde = zweite Runde mit getauschtem Heimrecht
  function spielplan(ids, rueckrunde) {
    const r = ids.slice();
    if (r.length % 2) r.push(null);
    const n = r.length, hin = [];
    for (let tag = 0; tag < n - 1; tag++) {
      for (let i = 0; i < n / 2; i++) {
        const a = r[i], b = r[n - 1 - i];
        if (a !== null && b !== null) hin.push({ tag: tag + 1, heim: tag % 2 ? b : a, gast: tag % 2 ? a : b, th: null, tg: null });
      }
      r.splice(1, 0, r.pop());
    }
    if (!rueckrunde) return hin;
    return hin.concat(hin.map(s => ({ tag: s.tag + n - 1, heim: s.gast, gast: s.heim, th: null, tg: null })));
  }

  const gespielt = s => s.th !== null && s.tg !== null;

  function zaehlen(ids, spiele) {
    const z = new Map(ids.map(id => [id, { id, sp: 0, s: 0, u: 0, n: 0, tore: 0, gegen: 0, pkt: 0 }]));
    for (const m of spiele.filter(gespielt)) {
      const h = z.get(m.heim), g = z.get(m.gast);
      if (!h || !g) continue;
      h.sp++; g.sp++;
      h.tore += m.th; h.gegen += m.tg; g.tore += m.tg; g.gegen += m.th;
      if (m.th > m.tg) { h.s++; g.n++; h.pkt += 3; }
      else if (m.th < m.tg) { g.s++; h.n++; g.pkt += 3; }
      else { h.u++; g.u++; h.pkt++; g.pkt++; }
    }
    return [...z.values()];
  }

  const diff = z => z.tore - z.gegen;
  const basis = (a, b) => b.pkt - a.pkt || diff(b) - diff(a) || b.tore - a.tore;

  // Reihenfolge: Punkte, Tordifferenz, Tore, direkter Vergleich, sonst Reihenfolge der Auslosung
  function tabelle(ids, spiele) {
    const t = zaehlen(ids, spiele).sort(basis);
    for (let i = 0; i < t.length;) {
      let j = i + 1;
      while (j < t.length && basis(t[i], t[j]) === 0) j++;
      if (j - i > 1) {
        const teil = t.slice(i, j), tids = teil.map(x => x.id);
        const direkt = new Map(zaehlen(tids, spiele.filter(m => tids.includes(m.heim) && tids.includes(m.gast))).map(x => [x.id, x]));
        teil.sort((a, b) => basis(direkt.get(a.id), direkt.get(b.id)));
        t.splice(i, teil.length, ...teil);
      }
      i = j;
    }
    return t;
  }

  // Setzpositionen eines KO-Baums, z. B. 4 -> [1,4,2,3]
  function positionen(groesse) {
    let p = [1];
    while (p.length < groesse) {
      const n = p.length * 2;
      p = p.flatMap(x => [x, n + 1 - x]);
    }
    return p;
  }

  // qualifizierte: [{id, gruppe, platz}] -> erste KO-Runde als Paare, null = Freilos
  function koPaare(qualifizierte) {
    const setz = qualifizierte.slice().sort((a, b) => a.platz - b.platz || a.gruppe - b.gruppe);
    let groesse = 2;
    while (groesse < setz.length) groesse *= 2;
    const pos = positionen(groesse).map(n => setz[n - 1] || null);
    const paare = [];
    for (let i = 0; i < groesse; i += 2) paare.push([pos[i], pos[i + 1]]);
    // Gruppengegner sollen nicht direkt wieder aufeinandertreffen
    const gleich = (a, b) => a && b && a.gruppe === b.gruppe;
    for (const p of paare) {
      if (!gleich(p[0], p[1])) continue;
      const q = paare.find(q => q !== p && q[1] && q[1].platz === p[1].platz && !gleich(p[0], q[1]) && !gleich(q[0], p[1]));
      if (q) [p[1], q[1]] = [q[1], p[1]];
    }
    return paare.map(p => p.map(x => x && x.id));
  }

  // Ergebnis gilt nur, wenn es für genau diese Paarung eingetragen wurde
  function ergebnis(results, key, a, b) {
    const e = results[key];
    return e && e.a === a && e.b === b ? e : null;
  }

  function sieger(e) {
    if (!e || e.th === null || e.tg === null) return null;
    if (e.th !== e.tg) return e.th > e.tg ? e.a : e.b;
    if (e.ph === null || e.pg === null || e.ph === e.pg) return null;
    return e.ph > e.pg ? e.a : e.b;
  }

  // Baut alle KO-Runden aus der ersten Runde und den eingetragenen Ergebnissen.
  // undefined = steht noch nicht fest, null = Freilos
  function koBaum(ko, platz3) {
    const runden = [];
    let paare = ko.paare;
    for (let r = 0; ; r++) {
      const spiele = paare.map(([a, b], i) => {
        const key = r + '-' + i;
        const e = a && b ? ergebnis(ko.results, key, a, b) : null;
        let w;
        if (a === null) w = b; else if (b === null) w = a; else w = sieger(e) || undefined;
        return { key, a, b, e, sieger: w };
      });
      runden.push(spiele);
      if (spiele.length === 1) break;
      paare = [];
      for (let i = 0; i < spiele.length; i += 2) paare.push([spiele[i].sieger, spiele[i + 1].sieger]);
    }
    let dritter = null;
    if (platz3 && runden.length > 1) {
      const [a, b] = runden[runden.length - 2].map(m =>
        m.sieger && m.a && m.b ? (m.sieger === m.a ? m.b : m.a) : (m.sieger === undefined ? undefined : null));
      if (a !== null && b !== null) dritter = { key: 'p3', a, b, e: a && b ? ergebnis(ko.results, 'p3', a, b) : null };
    }
    return { runden, dritter };
  }

  const api = { spielplan, tabelle, koPaare, koBaum, sieger, gespielt };
  if (typeof module !== 'undefined') module.exports = api; else global.Logik = api;
})(this);
