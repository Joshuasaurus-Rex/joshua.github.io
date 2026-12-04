import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { pdfjs } from '../pdf/pdfjs';
import type { ReportData } from './docx';

const b64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
/** pdf-lib (Standardschrift) kann nur WinAnsi: alles andere durch „?“ ersetzen. */
const clean = (t: string) => t.replace(/[‐-―]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...')
  .replace(/[^\x20-\x7E\xA0-\xFF€‚„•]/g, '?').replace(/\s+/g, ' ').trim();

/** Ausbildungsnachweis als PDF: leeres Original-Formular als Hintergrund, Texte an den exakten Feldpositionen. */
export async function nachweisPdf(data: ReportData, signature?: Uint8Array): Promise<Blob> {
  const { BG_B64, POS } = await import('./nachweisPdfBg');
  const doc = await PDFDocument.load(b64(BG_B64)), page = doc.getPage(0), font = await doc.embedFont(StandardFonts.Helvetica);
  const H = page.getHeight(), SIZE = 10;
  const draw = (t: string, x: number, top: number, f: PDFFont, size: number) => page.drawText(t, { x, y: H - top - 0.905 * size, size, font: f, color: rgb(0, 0, 0) });
  const fit = (t: string, maxW: number) => { let s = SIZE; while (s > 6.5 && font.widthOfTextAtSize(t, s) > maxW) s -= 0.5; while (t.length > 1 && font.widthOfTextAtSize(t, s) > maxW) t = t.slice(0, -1); return { t, s }; };
  /** align: l = linksbündig ab Feldanfang, r = rechtsbündig bis rechte Kante, c = zentriert um die Feldmitte */
  const put = (key: string, maxW: number, align: 'l' | 'r' | 'c' = 'l', rightEdge?: number) => {
    const p = POS[key], raw = data[key]; if (!p || !raw) return; const { t, s } = fit(clean(raw), maxW); if (!t) return;
    const w = font.widthOfTextAtSize(t, s);
    draw(t, align === 'l' ? p[0] : align === 'r' ? (rightEdge ?? p[2]) - w : (p[0] + p[2]) / 2 - w / 2, p[1] + (SIZE - s) * 0.45, font, s);
  };
  put('name', 140); put('abteilung', 135); put('von_kurz', 40); put('bis_kurz', 40); put('jahr', 35);
  for (const k of ['mo', 'di', 'mi', 'do', 'fr']) {
    for (let i = 1; i <= 4; i++) { put(`${k}${i}`, 385); put(`${k}${i}_h`, 30, 'r', 503.4); }
    put(`${k}_std`, 30);
  }
  put('stunden_gesamt', 36, 'r', 538.9); put('datum', 80, 'c');
  if (signature) {   // Unterschrift über der Linie „Unterschrift des Auszubildenden“
    const img = await doc.embedPng(signature), h = 30, w = Math.min(110, (img.width / img.height) * h), hh = w / (img.width / img.height);
    page.drawImage(img, { x: 218 - w / 2, y: H - 728, width: w, height: hh });
  }
  // Bemerkungen: Umbruch im linken Kasten
  const bem = clean(data.bemerkungen ?? '').length ? (data.bemerkungen ?? '').split('\n') : [], p = POS.bemerkungen; let y = p[1], n = 0; const lines: string[] = [];
  for (const para of bem) { let cur = ''; for (const w of clean(para).split(' ')) { const t = cur ? cur + ' ' + w : w; if (font.widthOfTextAtSize(t, 9) > 192 && cur) { lines.push(cur); cur = w; } else cur = t; } lines.push(cur); }
  for (const l of lines) { if (n++ >= 8) break; draw(l, p[0], y, font, 9); y += 11; }
  return new Blob([await doc.save() as BlobPart], { type: 'application/pdf' });
}

/** Erste Seite als Bild (für die Vorschau in der App). */
export async function pdfFirstPageUrl(blob: Blob, width = 900): Promise<string> {
  const pdf = await (await pdfjs()).getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise, pg = await pdf.getPage(1);
  const v0 = pg.getViewport({ scale: 1 }), v = pg.getViewport({ scale: width / v0.width }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height;
  await pg.render({ canvasContext: c.getContext('2d')!, viewport: v, canvas: c } as never).promise; return c.toDataURL('image/png');
}
