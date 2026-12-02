import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';

/** Alle Platzhalter, die die App befüllt (so heißen sie in der Word-Vorlage: {kw}, {taetigkeiten}, …). */
export const PLACEHOLDERS: [key: string, label: string][] = [
  ['name', 'Name Auszubildende/r'], ['beruf', 'Ausbildungsberuf'], ['ausbildungsjahr', 'Ausbildungsjahr'],
  ['kw', 'Kalenderwoche'], ['jahr', 'Jahr'], ['von', 'Datum von'], ['bis', 'Datum bis'],
  ['taetigkeiten', 'Betriebliche Tätigkeiten'], ['schule', 'Berufsschule / Unterricht'],
  ['stunden_betrieb', 'Stunden Betrieb'], ['stunden_schule', 'Stunden Schule'], ['stunden_gesamt', 'Stunden gesamt'], ['datum', 'Heutiges Datum'],
];

export type ReportData = Record<string, string>;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const p = (t: string, bold = false, size = 22) => `<w:p><w:r><w:rPr>${bold ? '<w:b/>' : ''}<w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r></w:p>`;
const cell = (inner: string, w: number, shade = false) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${shade ? '<w:shd w:val="clear" w:color="auto" w:fill="EDEDED"/>' : ''}</w:tcPr>${inner}</w:tc>`;
const borders = '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(b => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="888888"/>`).join('') + '</w:tblBorders>';
const table = (rows: string[]) => `<w:tbl><w:tblPr><w:tblW w:w="9400" w:type="dxa"/>${borders}<w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr>${rows.join('')}</w:tbl>`;
const row = (...cells: string[]) => `<w:tr>${cells.join('')}</w:tr>`;

/** Standardvorlage mit Platzhaltern – als Ausgangspunkt, bis eine eigene Vorlage hochgeladen wird. */
export function defaultTemplate(): Uint8Array {
  const body = [
    p('Ausbildungsnachweis', true, 36), p(''),
    table([
      row(cell(p('Name', true), 2600, true), cell(p('{name}'), 6800)),
      row(cell(p('Ausbildungsberuf', true), 2600, true), cell(p('{beruf}'), 6800)),
      row(cell(p('Ausbildungsjahr', true), 2600, true), cell(p('{ausbildungsjahr}'), 6800)),
      row(cell(p('Kalenderwoche', true), 2600, true), cell(p('KW {kw} / {jahr}   ({von} – {bis})'), 6800)),
    ]), p(''),
    table([
      row(cell(p('Betriebliche Tätigkeiten', true), 7600, true), cell(p('Stunden', true), 1800, true)),
      row(cell(p('{taetigkeiten}'), 7600), cell(p('{stunden_betrieb}'), 1800)),
      row(cell(p('Berufsschule / Unterricht', true), 7600, true), cell(p('Stunden', true), 1800, true)),
      row(cell(p('{schule}'), 7600), cell(p('{stunden_schule}'), 1800)),
      row(cell(p('Gesamtstunden', true), 7600, true), cell(p('{stunden_gesamt}', true), 1800, true)),
    ]), p(''), p(''),
    p('Datum: {datum}'), p(''), p('______________________          ______________________'), p('Unterschrift Auszubildende/r          Unterschrift Ausbilder/in'),
  ].join('');
  const z = new PizZip();
  z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return z.generate({ type: 'uint8array', compression: 'DEFLATE' });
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
