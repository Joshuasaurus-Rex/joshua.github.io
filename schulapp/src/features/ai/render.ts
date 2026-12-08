import { fontCss } from '../../lib/text';
import { db } from '../../db/db';
import type { Doc, Page, PageContent } from '../../db/schema';
import { drawShape, outline, inkOrder, HL_ALPHA } from '../../components/InkCanvas';
import { loadPdf } from '../pdf/pdfjs';

const wrapText = (g: CanvasRenderingContext2D, text: string, maxW: number): string[] => {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const t = line ? line + ' ' + word : word;
      if (line && g.measureText(t).width > maxW) { out.push(line); line = word; } else line = t;
    }
    out.push(line);
  }
  return out;
};

/** Rendert eine Seite (PDF-Hintergrund, Bilder, Handschrift, Formen, Text) als JPEG für die KI. Gibt base64 ohne Prefix zurück. */
export async function renderPageJpeg(doc: Doc, page: Page, c: PageContent, width = 1200, quality = 0.75): Promise<string> {
  return (await renderPageCanvas(doc, page, c, width)).toDataURL('image/jpeg', quality).split(',')[1];
}

/** Wie renderPageJpeg, liefert aber das Canvas (Faktor k = canvas.width / Seitenbreite). */
export async function renderPageCanvas(doc: Doc, page: Page, c: PageContent, width = 1200): Promise<HTMLCanvasElement> {
  const pw = page.w ?? 1240, ph = page.h ?? 1754;
  const k = Math.min(2, width / pw);
  const cv = document.createElement('canvas'); cv.width = Math.round(pw * k); cv.height = Math.round(ph * k);
  const g = cv.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);

  const src = page.srcPage ?? page.index + 1;
  if (doc.kind === 'pdf' && doc.pdfBlobId && src > 0) {
    const pdf = await loadPdf(doc.pdfBlobId), pg = await pdf.getPage(src), base = pg.getViewport({ scale: 1 });
    const vp = pg.getViewport({ scale: cv.width / base.width });
    const off = document.createElement('canvas'); off.width = Math.floor(vp.width); off.height = Math.floor(vp.height);
    await pg.render({ canvas: off, canvasContext: off.getContext('2d')!, viewport: vp }).promise;
    g.drawImage(off, 0, 0, cv.width, cv.height);
  }

  g.setTransform(k, 0, 0, k, 0, 0);
  for (const im of c.images ?? []) {
    const rec = await db.blobs.get(im.blobId); if (!rec) continue;
    try { const bmp = await createImageBitmap(rec.data); g.drawImage(bmp, im.x, im.y, im.w, im.h); bmp.close(); } catch { /* Bild überspringen */ }
  }
  for (const s of inkOrder(c.strokes)) {
    const p = outline(s); if (!p) continue;
    g.globalAlpha = s.tool === 'highlighter' ? HL_ALPHA : 1; g.fillStyle = s.color; g.fill(p);
  }
  g.globalAlpha = 1;
  for (const s of c.shapes) drawShape(g, s);
  for (const t of c.textBoxes) {
    g.font = fontCss(t); g.fillStyle = t.color; g.textBaseline = 'top';
    wrapText(g, t.text, t.w).forEach((ln, i) => g.fillText(ln, t.x, t.y + i * t.size * (t.lh ?? 1.4)));
  }
  return cv;
}
