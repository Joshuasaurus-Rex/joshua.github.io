// Holt die letzten Spiele aller Clubs aus turnier/data/turnier.json und sammelt sie in spiele.json.
// EA liefert nur die letzten 10 Spiele je Club, darum regelmäßig laufen lassen.
import { readFile, writeFile } from 'node:fs/promises';

const BASIS = process.env.EA_BASIS || 'https://proclubs.ea.com/api/fc/';
const ORDNER = new URL('../../turnier/data/', import.meta.url);
const PLATTFORM = process.env.EA_PLATTFORM || 'common-gen5';
const ARTEN = ['friendlyMatch'];

const lesen = async (datei, sonst) => {
  try { return JSON.parse(await readFile(new URL(datei, ORDNER), 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return sonst; throw e; }
};

const turnier = await lesen('turnier.json', { teams: [] });
const clubs = [...new Set(turnier.teams.map(t => String(t.clubId || '')).filter(id => /^\d+$/.test(id)))];
if (!clubs.length) { console.log('Keine Club-IDs in turnier/data/turnier.json'); process.exit(0); }

const alt = await lesen('spiele.json', []);
const spiele = new Map(alt.map(s => [s.matchId, s]));
let fehler = 0;

for (const club of clubs) {
  for (const art of ARTEN) {
    const url = new URL('clubs/matches', BASIS);
    url.search = new URLSearchParams({ platform: PLATTFORM, clubIds: club, matchType: art, maxResultCount: '10' });
    try {
      const antwort = await fetch(url, {
        signal: AbortSignal.timeout(20000),
        headers: {
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0 Safari/537.36',
          accept: 'application/json',
          'accept-language': 'de-DE,de;q=0.9,en;q=0.8',
        },
      });
      if (!antwort.ok) throw new Error('HTTP ' + antwort.status);
      for (const m of await antwort.json()) {
        // Nur Spiele zwischen zwei Turnier-Clubs behalten
        const beide = Object.keys(m.clubs || {});
        if (beide.length === 2 && beide.every(id => clubs.includes(id))) spiele.set(String(m.matchId), kurz(m));
      }
    } catch (e) {
      fehler++;
      console.error(`Club ${club} (${art}): ${e.message}`);
    }
  }
}

// Nur das speichern, was die Seite anzeigt
function kurz(m) {
  const n = v => Number(v) || 0;
  return {
    matchId: String(m.matchId),
    zeit: n(m.timestamp),
    tore: Object.fromEntries(Object.entries(m.clubs).map(([id, c]) => [id, n(c.goals)])),
    spieler: Object.entries(m.players || {}).flatMap(([club, liste]) => Object.values(liste).map(p => ({
      club, name: String(p.playername || '?'), note: n(p.rating), tore: n(p.goals), vorlagen: n(p.assists),
      schuesse: n(p.shots), paesse: n(p.passesmade), passversuche: n(p.passattempts),
      zweikaempfe: n(p.tacklesmade), paraden: n(p.saves), rot: n(p.redcards), mvp: n(p.mom),
    }))),
  };
}

const neu = [...spiele.values()].sort((a, b) => a.zeit - b.zeit);
console.log(`${neu.length - alt.length} neue Spiele, ${neu.length} gesamt, ${fehler} Fehler`);
if (neu.length !== alt.length) await writeFile(new URL('spiele.json', ORDNER), JSON.stringify(neu, null, 1) + '\n');
if (fehler === clubs.length * ARTEN.length) process.exit(1);
