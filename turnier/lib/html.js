const { OFFENES_ENDE } = require('../config.js');
// Kleine HTML-Helfer: alles, was eingesetzt wird, wird maskiert, außer es ist selbst html``.
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const maske = v => {
  if (v instanceof Html) return v.s;
  if (Array.isArray(v)) return v.map(maske).join('');
  if (v === null || v === undefined || v === false) return '';
  return String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
};
const html = (teile, ...werte) => new Html(teile.reduce((a, t, i) => a + maske(werte[i - 1]) + t));

const datum = s => s === OFFENES_ENDE ? 'offen' : s ? new Date(s * 1000).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : '';

function seite({ titel, nav = [], inhalt, meldung, neuLaden }) {
  return String(html`<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${neuLaden ? html`<meta http-equiv="refresh" content="60">` : ''}
<title>${titel}</title><link rel="stylesheet" href="/style.css"></head>
<body><header><p class="kopf"><a href="/">Pro Clubs Turniere</a><a href="/admin">Admin</a></p><h1>${titel}</h1>
<nav>${nav.map(([url, text, aktiv]) => html`<a href="${url}" class="${aktiv ? 'aktiv' : ''}">${text}</a>`)}</nav></header>
<main>${meldung ? html`<p class="karte meldung">${meldung}</p>` : ''}${inhalt}</main></body></html>`);
}

module.exports = { html, seite, datum };
