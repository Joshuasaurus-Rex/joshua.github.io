import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import { NACHWEIS_B64 } from './nachweisVorlage';

export const DAYS: [key: string, label: string][] = [['mo', 'Montag'], ['di', 'Dienstag'], ['mi', 'Mittwoch'], ['do', 'Donnerstag'], ['fr', 'Freitag']];

/** Alle Platzhalter, die die App befüllt (so heißen sie in der Word-Vorlage: {kw}, {taetigkeiten}, …). */
export const PLACEHOLDERS: [key: string, label: string][] = [
  ['name', 'Name Auszubildende/r'], ['beruf', 'Ausbildungsberuf'], ['ausbildungsjahr', 'Ausbildungsjahr'],
  ['kw', 'Kalenderwoche'], ['jahr', 'Jahr'], ['von', 'Datum von'], ['bis', 'Datum bis'],
  ['taetigkeiten', 'Betriebliche Tätigkeiten'], ['schule', 'Berufsschule / Unterricht'],
  ['stunden_betrieb', 'Stunden Betrieb'], ['stunden_schule', 'Stunden Schule'], ['stunden_gesamt', 'Wochenstunden gesamt'], ['datum', 'Heutiges Datum'],
  ['abteilung', 'Ausbildungsabteilung'], ['von_kurz', 'Woche von (TT.MM.)'], ['bis_kurz', 'Woche bis (TT.MM.)'], ['bemerkungen', 'Besondere Bemerkungen'],
  ...DAYS.flatMap(([k, n]) => [[`${k}1`, `${n} Zeile 1 (bis ${k}4)`], [`${k}1_h`, `${n} Einzelstunden Zeile 1`], [`${k}_std`, `${n} Stunden gesamt`]] as [string, string][]),
];

export type ReportData = Record<string, string>;

/** Standardvorlage: der Ausbildungsnachweis des Betriebs (1:1 wie die Original-Vorlage, mit Platzhaltern). */
export function defaultTemplate(): Uint8Array {
  const bin = atob(NACHWEIS_B64), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Zahl im deutschen Format (7,8) */
export const deNum = (n: number) => (Math.round(n * 100) / 100).toString().replace('.', ',');
export const deNum1 = (n: number) => n.toFixed(1).replace('.', ',');
export const parseNum = (t: string) => { const n = parseFloat(t.replace(',', '.')); return Number.isFinite(n) ? n : 0; };
export type Day = { text: string; hours: string };
/** Tage → Platzhalter (max. 4 Zeilen je Tag, Rest wird an Zeile 4 angehängt). */
export function dayData(days: Day[]): { data: ReportData; total: number; overflow: string[] } {
  const data: ReportData = {}; let total = 0; const overflow: string[] = [];
  DAYS.forEach(([k, name], i) => {
    const d = days[i] ?? { text: '', hours: '' }, lines = d.text.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length > 4) { overflow.push(name); lines.splice(3, lines.length - 3, lines.slice(3).join('; ')); }
    for (let j = 0; j < 4; j++) { data[`${k}${j + 1}`] = lines[j] ?? ''; data[`${k}${j + 1}_h`] = ''; }
    const h = parseNum(d.hours); total += h; data[`${k}_std`] = d.hours.trim() ? deNum(h) : '';
  });
  return { data, total, overflow };
}

const open = (buf: ArrayBuffer | Uint8Array) => new Docxtemplater(new PizZip(buf), { paragraphLoop: true, linebreaks: true, delimiters: { start: '{', end: '}' }, nullGetter: () => '' });

/** Platzhalter in der Vorlage finden (zur Kontrolle für den Nutzer). */
export function scanTemplate(buf: ArrayBuffer | Uint8Array): { found: string[]; unknown: string[] } {
  const text = open(buf).getFullText();
  const found = [...new Set([...text.matchAll(/\{([#/^]?[\w.]+)\}/g)].map(m => m[1]))];
  const known = PLACEHOLDERS.map(([k]) => k);
  return { found: found.filter(f => known.includes(f)), unknown: found.filter(f => !known.includes(f)) };
}

export function fillTemplate(buf: ArrayBuffer | Uint8Array, data: ReportData): Blob {
  const doc = open(buf); doc.render(data);
  return doc.getZip().generate({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', compression: 'DEFLATE' });
}

/** Word-Vorschau als HTML (vereinfacht – das genaue Layout sieht man in Word). */
export async function docxToHtml(blob: Blob): Promise<string> {
  const mammoth = (await import('mammoth/mammoth.browser')) as unknown as { convertToHtml: (o: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }> };
  return (await mammoth.convertToHtml({ arrayBuffer: await blob.arrayBuffer() })).value;
}

/** ISO-Kalenderwoche → Montag */
export const mondayOfWeek = (year: number, week: number) => {
  const jan4 = new Date(Date.UTC(year, 0, 4)), dow = jan4.getUTCDay() || 7;
  return new Date(Date.UTC(year, 0, 4 - dow + 1 + (week - 1) * 7));
};
export const isoWeek = (d: Date) => {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())), dow = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dow);
  return { year: t.getUTCFullYear(), week: Math.ceil(((+t - +new Date(Date.UTC(t.getUTCFullYear(), 0, 1))) / 864e5 + 1) / 7) };
};
export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const de = (isoDate: string) => isoDate.split('-').reverse().join('.');
