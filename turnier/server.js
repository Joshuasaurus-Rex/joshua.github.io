const http = require('http');
const fs = require('fs');
const path = require('path');
const config = require('./config.js');
const { oeffnen } = require('./lib/db.js');
const { oeffentlich } = require('./lib/seiten.js');
const { admin } = require('./lib/admin.js');
const sync = require('./lib/sync.js');
const { seite } = require('./lib/html.js');

const CSS = fs.readFileSync(path.join(__dirname, 'public', 'style.css'));

function formular(req) {
  return new Promise((ok, fehler) => {
    let text = '';
    req.on('data', d => { text += d; if (text.length > 20000) req.destroy(); });
    req.on('end', () => ok(Object.fromEntries(new URLSearchParams(text))));
    req.on('error', fehler);
  });
}

function bauen(db) {
  return http.createServer(async (req, res) => {
    const senden = (status, inhalt, kopf = {}) => {
      res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', ...kopf });
      res.end(inhalt);
    };
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/style.css') return senden(200, CSS, { 'content-type': 'text/css' });
      if (url.pathname === '/admin' || url.pathname.startsWith('/admin/')) {
        let f = null;
        if (req.method === 'POST') {
          // Formulare nur von der eigenen Seite annehmen
          const herkunft = req.headers.origin;
          if (herkunft && new URL(herkunft).host !== req.headers.host) return senden(403, 'Verboten');
          f = await formular(req);
        }
        const a = await admin(db, req, url, f);
        if (a.ziel) return senden(a.status, '', { location: a.ziel, ...(a.cookie ? { 'set-cookie': a.cookie } : {}) });
        return senden(a.status, a.html, { 'cache-control': 'no-store' });
      }
      const inhalt = req.method === 'GET' ? oeffentlich(db, url.pathname) : null;
      if (inhalt) return senden(200, inhalt);
      senden(404, seite({ titel: 'Nicht gefunden', inhalt: '' }));
    } catch (e) {
      console.error(e);
      senden(500, seite({ titel: 'Fehler', inhalt: 'Da ist etwas schiefgelaufen.' }));
    }
  });
}

if (require.main === module) {
  const db = oeffnen(config.DB_DATEI);
  bauen(db).listen(config.PORT, config.HOST, () => {
    console.log(`Seite läuft: http://localhost:${config.PORT}  (Admin: /admin)`);
    if (process.env.OHNE_ABFRAGE !== '1') sync.starten(db, config.ABFRAGE_MINUTEN);
  });
}

module.exports = { bauen };
