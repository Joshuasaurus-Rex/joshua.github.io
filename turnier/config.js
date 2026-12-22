module.exports = {
  PORT: Number(process.env.PORT) || 3000,
  // 127.0.0.1 = nur dieser Rechner. HOST=0.0.0.0 gibt die Seite im Heimnetz frei (z. B. fürs Handy).
  HOST: process.env.HOST || '127.0.0.1',
  DB_DATEI: process.env.DB_DATEI || require('path').join(__dirname, 'data', 'turnier.db'),
  ABFRAGE_MINUTEN: Number(process.env.ABFRAGE_MINUTEN) || 3,
  // Wird gespeichert, wenn ein Turnier kein festes Ende hat (Jahr 2100)
  OFFENES_ENDE: 4102444800,
  // Ereignis-IDs für Gelbe Karten in match_event_aggregate_0..3 (nicht offiziell von EA)
  GELB_IDS: [95, 213],
  // Ein 0:0 unterhalb dieser Spielzeit (Sekunden) gilt als früher Abbruch
  ABBRUCH_SEKUNDEN: 900,
};
