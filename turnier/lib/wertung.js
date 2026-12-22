// Wertungsregeln für ein Spiel im EA-Format. Alle Zahlen kommen als Text.
const { GELB_IDS, ABBRUCH_SEKUNDEN } = require('../config.js');

const zahl = v => {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const spielerVon = (spiel, clubId) => Object.values((spiel.players || {})[clubId] || {});

// Regel 1: SCORE des ersten Spielers hat Vorrang vor den Toren des Clubs
function tore(spiel, clubId) {
  const erster = spielerVon(spiel, clubId)[0];
  const score = erster ? zahl(erster.SCORE) : null;
  if (score !== null) return score;
  const clubs = spiel.clubs || {};
  const eigene = zahl((clubs[clubId] || {}).goals);
  if (eigene !== null) return eigene;
  const gegner = Object.keys(clubs).find(id => id !== String(clubId));
  return zahl((clubs[gegner] || {}).goalsAgainst) ?? 0;
}

function bewerten(spiel) {
  const ids = Object.keys(spiel.clubs || {});
  const ergebnis = Object.fromEntries(ids.map(id => [id, tore(spiel, id)]));
  const dauer = Math.max(0, ...ids.flatMap(id => spielerVon(spiel, id)).map(p => zahl(p.secondsPlayed) || 0));
  // Regel 2 und 3
  const nichtGewertet = ids.length !== 2 || (ids.every(id => ergebnis[id] === 0) && dauer > 0 && dauer < ABBRUCH_SEKUNDEN);
  // Regel 4
  const abbruch = ids.some(id => String(spiel.clubs[id].winnerByDnf) === '1');
  return { tore: ergebnis, dauer, nichtGewertet, abbruch };
}

// "95:1,213:2" -> Summe der gesuchten IDs; ungültige Paare werden ignoriert
function gelbeKarten(spieler, ids = GELB_IDS) {
  let summe = 0;
  for (let i = 0; i < 4; i++) {
    for (const paar of String(spieler['match_event_aggregate_' + i] || '').split(',')) {
      const treffer = /^\s*(\d+)\s*:\s*(\d+)\s*$/.exec(paar);
      if (treffer && ids.includes(Number(treffer[1]))) summe += Number(treffer[2]);
    }
  }
  return summe;
}

function spielerwerte(spiel, clubId) {
  return Object.entries((spiel.players || {})[clubId] || {}).map(([id, p]) => {
    const n = f => zahl(p[f]) || 0;
    return {
      id, club: String(clubId), name: String(p.playername || '?'), pos: String(p.pos || ''),
      note: n('rating'), tore: n('goals'), vorlagen: n('assists'), schuesse: n('shots'),
      paesse: n('passesmade'), passversuche: n('passattempts'),
      zweikaempfe: n('tacklesmade'), zweikampfversuche: n('tackleattempts'),
      paraden: n('saves'), gegentore: n('goalsconceded'), mvp: n('mom'),
      gelb: gelbeKarten(p), rot: n('redcards'),
    };
  });
}

module.exports = { tore, bewerten, gelbeKarten, spielerwerte };
