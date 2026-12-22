// Prüft, ob EA von diesem Rechner aus antwortet:  node ea-pruefen.mjs [Clubname]
import { createRequire } from 'node:module';
const ea = createRequire(import.meta.url)('./lib/ea.js');

const name = process.argv[2] || 'united';
const pruefen = async (was, f) => {
  try {
    const r = await f();
    console.log(`OK     ${was}: ${Array.isArray(r) ? r.length + ' Einträge' : r ? 'Antwort erhalten' : 'leer'}`);
    return r;
  } catch (e) {
    process.exitCode = 1;
    console.log(`FEHLER ${was}: ${e.cause?.code || e.message}`);
  }
};

const treffer = await pruefen('Clubsuche', () => ea.suche(name));
if (treffer?.length) {
  const id = String(treffer[0].clubId);
  await pruefen('Clubinfo', () => ea.info(id));
  await pruefen('Gesamtbilanz', () => ea.gesamtbilanz(id));
  await pruefen('Mitglieder', () => ea.mitglieder(id));
  await pruefen('Freundschaftsspiele', () => ea.spiele(id));
}
console.log(process.exitCode ? '\nEA antwortet von hier nicht vollständig.' : '\nEA antwortet. Der Server kann die Daten abrufen.');
