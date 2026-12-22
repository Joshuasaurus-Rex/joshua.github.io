// Hintergrunddienst: holt regelmäßig die Spiele aller Turnier-Clubs.
const ea = require('./ea.js');
const { spieleSpeichern } = require('./db.js');

const status = { zuletzt: null, neu: 0, fehler: [] };
let laeuft = false;
const pause = ms => new Promise(r => setTimeout(r, ms));

async function durchlauf(db, { api = ea, warten = 1500 } = {}) {
  if (laeuft) return status;
  laeuft = true;
  try {
    const jetzt = Math.floor(Date.now() / 1000);
    // Nur laufende Turniere (mit einem Tag Nachlauf)
    const clubs = db.prepare(`SELECT DISTINCT club FROM teilnehmer JOIN turnier ON turnier.id = turnier
      WHERE start <= ? AND ende + 86400 >= ?`).all(jetzt, jetzt).map(r => r.club);
    let neu = 0;
    const fehler = [];
    for (const club of clubs) {
      try {
        neu += spieleSpeichern(db, await api.spiele(club), 'friendlyMatch');
        const cache = db.prepare('SELECT stand FROM club_cache WHERE club = ?').get(club);
        if (!cache || jetzt - cache.stand > 3600) {
          const daten = { bilanz: await api.gesamtbilanz(club), mitglieder: await api.mitglieder(club) };
          db.prepare('INSERT OR REPLACE INTO club_cache (club, stand, daten) VALUES (?, ?, ?)')
            .run(club, jetzt, JSON.stringify(daten));
        }
      } catch (e) {
        fehler.push(`Club ${club}: ${e.message}`);
        console.error('Abfrage fehlgeschlagen -', `Club ${club}: ${e.message}`);
      }
      await pause(warten);
    }
    Object.assign(status, { zuletzt: jetzt, neu, fehler });
    return status;
  } finally {
    laeuft = false;
  }
}

function starten(db, minuten) {
  const los = () => durchlauf(db).catch(e => console.error('Abfrage fehlgeschlagen -', e));
  los();
  setInterval(los, minuten * 60000);
}

module.exports = { durchlauf, starten, status };
