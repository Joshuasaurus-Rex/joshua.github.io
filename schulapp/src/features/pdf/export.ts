import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { getStroke } from 'perfect-freehand';
import { strokeOpts, inkOrder, HL_ALPHA } from '../../components/InkCanvas';
import { db } from '../../db/db';
import type { Doc, Page, Shape } from '../../db/schema';

const col = (hex: string) => { const n = parseInt(hex.replace('#', ''), 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
const svgPath = (pts: number[][]) => pts.length ? 'M' + pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L') + 'Z' : '';

const FONT_MAP: Record<string, StandardFonts> = {
  sans: StandardFonts.Helvetica, sansB: StandardFonts.HelveticaBold, sansI: StandardFonts.HelveticaOblique, sansBI: StandardFonts.HelveticaBoldOblique,
  serif: StandardFonts.TimesRoman, serifB: StandardFonts.TimesRomanBold, serifI: StandardFonts.TimesRomanItalic, serifBI: StandardFonts.TimesRomanBoldItalic,
  mono: StandardFonts.Courier, monoB: StandardFonts.CourierBold, monoI: StandardFonts.CourierOblique, monoBI: StandardFonts.CourierBoldOblique,
  hand: StandardFonts.HelveticaOblique, handB: StandardFonts.HelveticaBoldOblique, handI: StandardFonts.HelveticaOblique, handBI: StandardFonts.HelveticaBoldOblique,
};

/** Erzeugt ein PDF (Original + handschriftliche Notizen als Vektoren; bei Notizen eine A4-Seite je Seite). */
export async function exportDoc(doc: Doc, pages: Page[]): Promise<Blob> {
  let out: PDFDocument;
  if (doc.kind === 'pdf' && doc.pdfBlobId) {
    // Neu zusammensetzen: Originalseiten in aktueller Reihenfolge, gelöschte weglassen, Leerseiten ergänzen
    const src = await PDFDocument.load(await (await db.blobs.get(doc.pdfBlobId))!.data.arrayBuffer());
    out = await PDFDocument.create();
    for (const p of pages) {
      const n = p.srcPage ?? p.index + 1;
      if (n > 0) out.addPage((await out.copyPages(src, [n - 1]))[0]); else out.addPage([(p.w ?? 1240) / 2, (p.h ?? 1754) / 2]);
    }
  } else { out = await PDFDocument.create(); for (let i = 0; i < pages.length; i++) out.addPage([595.28, 841.89]); }
  const fonts: Record<string, Awaited<ReturnType<PDFDocument['embedFont']>>> = {};

  for (let i = 0; i < pages.length; i++) {
    const p = pages[i], page = out.getPage(i), { width: W, height: H } = page.getSize();
    const lw = p.w ?? 1240, lh = p.h ?? 1754;
    const k = W / lw;                                          // logisch → PDF-Punkte
    const X = (x: number) => x * k, Y = (y: number) => H - y * (H / lh);

    for (const im of p.images ?? []) {                         // Bilder unter der Tinte
      const rec = await db.blobs.get(im.blobId); if (!rec) continue;
      const bytes = new Uint8Array(await rec.data.arrayBuffer());
      const img = rec.mime === 'image/png' ? await out.embedPng(bytes) : await out.embedJpg(bytes);
      page.drawImage(img, { x: X(im.x), y: Y(im.y + im.h), width: im.w * k, height: im.h * (H / lh) });
    }
    for (const s of inkOrder(p.strokes)) {
      const o = getStroke(s.points, strokeOpts(s));
      page.drawSvgPath(svgPath(o), { x: 0, y: H, scale: k, color: col(s.color), opacity: s.tool === 'highlighter' ? HL_ALPHA : 1, borderWidth: 0 });
    }
    for (const s of p.shapes as Shape[]) drawShape(page, s, X, Y, k);
    for (const t of p.textBoxes) {
      const safe = t.text.replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '?'); // Standardschriften = WinAnsi
      const fk = `${t.font ?? 'sans'}${t.bold ? 'B' : ''}${t.italic ? 'I' : ''}`;
      if (!fonts[fk]) fonts[fk] = await out.embedFont(FONT_MAP[fk] ?? StandardFonts.Helvetica);
      page.drawText(safe, { x: X(t.x), y: Y(t.y) - t.size * k, size: t.size * k, font: fonts[fk], color: col(t.color), maxWidth: t.w * k, lineHeight: t.size * k * (t.lh ?? 1.4) });
    }
  }
  const bytes = await out.save();
  return new Blob([bytes as BlobPart], { type: 'application/pdf' });
}

function drawShape(page: ReturnType<PDFDocument['getPage']>, s: Shape, X: (n: number) => number, Y: (n: number) => number, k: number) {
  const o = { color: col(s.color), thickness: s.size * k };
  const line = (x1: number, y1: number, x2: number, y2: number) => page.drawLine({ start: { x: X(x1), y: Y(y1) }, end: { x: X(x2), y: Y(y2) }, ...o, lineCap: 1 });
  if (s.type === 'rect') page.drawRectangle({ x: X(Math.min(s.x1, s.x2)), y: Y(Math.max(s.y1, s.y2)), width: Math.abs(s.x2 - s.x1) * k, height: Math.abs(s.y2 - s.y1) * k, borderColor: o.color, borderWidth: o.thickness });
  else if (s.type === 'ellipse') page.drawEllipse({ x: X((s.x1 + s.x2) / 2), y: Y((s.y1 + s.y2) / 2), xScale: Math.abs(s.x2 - s.x1) * k / 2, yScale: Math.abs(s.y2 - s.y1) * k / 2, borderColor: o.color, borderWidth: o.thickness });
  else {
    line(s.x1, s.y1, s.x2, s.y2);
    if (s.type === 'arrow') { const a = Math.atan2(s.y2 - s.y1, s.x2 - s.x1), h = 12 + s.size * 2; for (const d of [-0.5, 0.5]) line(s.x2, s.y2, s.x2 - h * Math.cos(a + d), s.y2 - h * Math.sin(a + d)); }
  }
}

export const download = (blob: Blob, name: string) => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
