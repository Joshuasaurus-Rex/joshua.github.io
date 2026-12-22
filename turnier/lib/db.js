const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

function oeffnen(datei) {
  if (datei !== ':memory:') fs.mkdirSync(path.dirname(datei), { recursive: true });
  const db = new DatabaseSync(datei);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS turnier (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, start INTEGER NOT NULL, ende INTEGER NOT NULL,
      weiter INTEGER NOT NULL DEFAULT 2, rueck INTEGER NOT NULL DEFAULT 0,
      ko INTEGER NOT NULL DEFAULT 1, platz3 INTEGER NOT NULL DEFAULT 1,
      ko_paare TEXT, ko_seit INTEGER
    );
    CREATE TABLE IF NOT EXISTS teilnehmer (
      turnier INTEGER NOT NULL REFERENCES turnier(id) ON DELETE CASCADE,
      club TEXT NOT NULL, name TEXT NOT NULL, gruppe INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (turnier, club)
    );
    CREATE TABLE IF NOT EXISTS ansetzung (
      id INTEGER PRIMARY KEY, turnier INTEGER NOT NULL REFERENCES turnier(id) ON DELETE CASCADE,
      gruppe INTEGER, ko_key TEXT, tag INTEGER NOT NULL DEFAULT 1,
      heim TEXT, gast TEXT, von INTEGER, bis INTEGER,
      th INTEGER, tg INTEGER, ph INTEGER, pg INTEGER, match_id TEXT
    );
    CREATE TABLE IF NOT EXISTS spiel (
      match_id TEXT PRIMARY KEY, zeit INTEGER NOT NULL, art TEXT NOT NULL, daten TEXT NOT NULL,
      status TEXT  -- NULL = nach Regeln, 'werten', 'ausschliessen'
    );
    CREATE TABLE IF NOT EXISTS club_cache (club TEXT PRIMARY KEY, stand INTEGER NOT NULL, daten TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS einstellung (name TEXT PRIMARY KEY, wert TEXT NOT NULL);
  `);
  return db;
}

// Speichert Spiele; doppelte matchId wird ignoriert. Gibt die Anzahl neuer Spiele zurück.
function spieleSpeichern(db, spiele, art) {
  const stmt = db.prepare('INSERT OR IGNORE INTO spiel (match_id, zeit, art, daten) VALUES (?, ?, ?, ?)');
  let neu = 0;
  for (const s of spiele) {
    if (!s || !s.matchId || !s.clubs) continue;
    neu += Number(stmt.run(String(s.matchId), Number(s.timestamp) || 0, art, JSON.stringify(s)).changes);
  }
  return neu;
}

module.exports = { oeffnen, spieleSpeichern };
