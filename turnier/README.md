# Pro Clubs Turnier (EA SPORTS FC 27)

## Starten
1. [Node.js](https://nodejs.org) installieren (Version 22.13 oder neuer, am besten LTS).
2. Windows: `start.bat` doppelklicken. Linux/Mac: `node server.js`
3. http://localhost:3000/admin öffnen und ein Passwort festlegen.

Es müssen keine Pakete installiert werden.

## Ausprobieren mit Beispieldaten
`node demo.js` (eigene Datenbank `data/demo.db`, fragt EA nicht ab)

## Turnier anlegen
1. Name und Start eintragen (Ende freiwillig), K.-o.-Runde an- oder abwählen.
2. Clubs per Club-ID oder Namenssuche hinzufügen und einer Gruppe zuweisen.
3. „Spielplan neu erzeugen“ (oder „Gruppen auslosen“).
4. Spielen. Gewertet werden Freundschaftsspiele zwischen Teilnehmern im Zeitraum.

Die Seite fragt EA alle 3 Minuten ab, **solange das Programm läuft**. EA liefert nur die
letzten 10 Spiele: War der Rechner aus, rechtzeitig wieder starten.

## Einstellungen
In `config.js` bzw. als Umgebungsvariablen: `PORT`, `HOST`, `ABFRAGE_MINUTEN`,
Gelbe-Karten-IDs (`GELB_IDS`) und die Grenze für frühe Abbrüche.

Vom Handy im selben WLAN: `HOST=0.0.0.0` setzen (Windows: `set HOST=0.0.0.0`, dann `node server.js`)
und `http://<IP des Rechners>:3000` öffnen. Die Verbindung ist unverschlüsselt, also nur im
eigenen Netz verwenden und nicht ins Internet freigeben.

## Prüfen
- `node ea-pruefen.mjs` – antwortet EA von diesem Rechner aus?
- `npm test` – Tests für Wertung, Karten und Zuordnung

## Sichern
Alles liegt in `data/turnier.db`. Zum Sichern das Programm beenden und den Ordner `data` kopieren.
Passwort vergessen: `node -e "require('./lib/db').oeffnen(require('./config').DB_DATEI).exec(\"DELETE FROM einstellung\")"`
