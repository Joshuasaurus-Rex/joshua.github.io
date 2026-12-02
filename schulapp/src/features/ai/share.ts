import { db } from '../../db/db';
import type { Doc, Page, PageContent } from '../../db/schema';
import { renderPageJpeg } from './render';
import { KINDS, MODES, type Kind, type Mode } from './gemini';
import { getSession } from '../sync/cloud';
import { syncNow } from '../sync/engine';

/** Vor dem Senden kurz abgleichen (max. 6 s), damit Typ/Zuordnung vom anderen Gerät sicher da sind. */
export async function syncFirst() {
  if (!getSession() || !navigator.onLine) return;
  await Promise.race([syncNow(), new Promise<void>(r => setTimeout(r, 6000))]).catch(() => {});
}

export const loadPrefs = (): { mode: Mode; kind: Kind } => {
  const m = localStorage.getItem('ai.mode') as Mode, k = localStorage.getItem('ai.kind') as Kind;
  return { mode: m in MODES ? m : 'check', kind: k in KINDS ? k : 'auto' };
};
export const savePrefs = (p: Partial<{ mode: Mode; kind: Kind }>) => { if (p.mode) localStorage.setItem('ai.mode', p.mode); if (p.kind) localStorage.setItem('ai.kind', p.kind); };

export const getOpenWeb = () => localStorage.getItem('ai.openWeb') !== '0';
export const setOpenWeb = (v: boolean) => localStorage.setItem('ai.openWeb', v ? '1' : '0');

export interface Plan { imgs: string[]; nTask: number; nOwn: number }
const asContent = (p: Page): PageContent => ({ strokes: p.strokes, shapes: p.shapes, textBoxes: p.textBoxes, images: p.images ?? [] });

/** Bilder in Reihenfolge: [Aufgabenseiten…, meine Seiten…]. Ohne Angabe: Lösungsblatt → zugehöriges Arbeitsblatt (alle Seiten), sonst nur die Seite selbst. */
export async function buildPlan(docIn: Doc, page: Page, content: PageContent, opts: { task?: { doc: Doc; from: number; to: number } | null; ownFrom?: number; ownTo?: number; width?: number; quality?: number } = {}): Promise<Plan> {
  await syncFirst();
  const doc: Doc = (await db.docs.get(docIn.id!)) ?? docIn;   // frisch aus der DB (Typ/Zuordnung)
  let task = opts.task;
  if (task === undefined && doc.role === 'loesung' && doc.pairId) {
    const d = await db.docs.get(doc.pairId); if (d) task = { doc: d, from: 1, to: Math.min(d.pageCount, 8) };
  }
  const imgs: string[] = []; let nTask = 0;
  if (task) {
    const tps = (await db.pages.where('docId').equals(task.doc.id!).sortBy('index')).filter(x => x.index >= task!.from - 1 && x.index <= task!.to - 1);
    if (!tps.length) throw new Error('Aufgabenblatt: Seiten nicht gefunden.');
    for (const tp of tps) imgs.push(await renderPageJpeg(task.doc, tp, asContent(tp), opts.width, opts.quality));
    nTask = tps.length;
  }
  // Lösungsblatt: standardmäßig ALLE Seiten (Lösungen gehen oft über mehrere Seiten); sonst nur die gewählte/sichtbare Seite
  const all = doc.role === 'loesung' || doc.role === 'ausgefuellt';
  const from = opts.ownFrom ?? (all ? 1 : page.index + 1), to = opts.ownTo ?? (all ? Infinity : page.index + 1);
  const own = (await db.pages.where('docId').equals(doc.id!).sortBy('index')).filter(x => x.index + 1 >= from && x.index + 1 <= to);
  for (const p of own) imgs.push(await renderPageJpeg(doc, p, p.id === page.id ? content : asContent(p), opts.width, opts.quality));
  if (imgs.length > 8) throw new Error('Maximal 8 Seiten auf einmal.');
  return { imgs, nTask, nOwn: own.length || 1 };
}

export function buildPrompt(o: { mode: Mode; kind: Kind; extra?: string; subject?: string; title: string; plan: Plan; stitched?: boolean; filled?: boolean }): string {
  const { mode, kind, extra, subject, title, plan: { nTask, nOwn }, stitched: asPdf, filled } = o;   // asPdf: alle Seiten kommen als EIN PDF (Gemini-App)
  const prefix = asPdf && nTask + nOwn > 1
    ? `Du bekommst ein PDF mit ${nTask + nOwn} Seite(n). Jede Seite hat oben einen farbigen Balken.${nTask ? ` Die ersten ${nTask} Seite(n) (blauer Balken „AUFGABENBLATT“) enthalten die Aufgaben, die folgenden ${nOwn} Seite(n) (grüner Balken „MEINE LÖSUNGEN“) meine handschriftliche Bearbeitung dazu. Beurteile meine Lösungen zu den Aufgaben. Löse die Aufgaben dafür selbst und vergleiche mit meinen Antworten.` : ' Die Seiten gehören zusammen.'}\n\n`
    : nTask
      ? `Du bekommst ${nTask + nOwn} Bilder. Die ersten ${nTask} Bild(er) sind das Aufgabenblatt (die Aufgaben), die letzten ${nOwn} Bild(er) sind meine handschriftliche Bearbeitung dazu (zusammenhängend über mehrere Seiten). Beurteile meine Lösungen zu den Aufgaben. Löse die Aufgaben dafür selbst und vergleiche mit meinen Antworten.\n\n`
      : nOwn > 1 ? `Du bekommst ${nOwn} aufeinanderfolgende Seiten, die zusammengehören.\n\n` : '';
  const kindText = (mode === 'check' || mode === 'solution' ? `\n\nAufgabenart (hat Vorrang vor dem Zeilenformat oben, falls es sich widerspricht): ${KINDS[kind].text}` : '') + (subject ? `\n\nFach: ${subject}.` : '');
  const filledText = filled && !nTask ? 'Das ist ein Arbeitsblatt: Die Aufgaben sind gedruckt, meine Antworten habe ich handschriftlich direkt auf das Blatt geschrieben. Beurteile meine handschriftlichen Antworten zu den gedruckten Aufgaben.\n\n' : '';
  return filledText + prefix + MODES[mode] + kindText + (extra?.trim() ? `\n\nZusätzliche Frage/Hinweis von mir: ${extra.trim()}` : '') + `\n\nThema/Titel: ${title}.`;
}

/** Für die PDF-Standardschrift (WinAnsi) unlesbare Zeichen ersetzen/entfernen */
const winAnsi = (t: string) => t.replace(/[✅✔]/g, 'richtig').replace(/❌/g, 'falsch').replace(/❓/g, 'unsicher').replace(/➖/g, '-').replace(/[^\n\x20-\x7E\u00A0-\u00FF\u201E\u201C\u201D\u2018\u2019\u2013\u2014\u2026\u20AC]/g, '');

/** Seiten → EIN PDF (jede Seite bleibt in voller Auflösung; Gemini liest PDFs seitenweise). Seite 1 = Auftrag/Frage (die Gemini-App verwirft beim Teilen sonst den Text), danach pro Seite ein beschrifteter Balken. */
async function makePdf(imgs: string[], nTask: number, name: string, promptText: string): Promise<File> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create(), bold = await pdf.embedFont(StandardFonts.HelveticaBold), font = await pdf.embedFont(StandardFonts.Helvetica), W = 595, bar = 22;
  // Auftragsseite(n)
  const size = 11, lh = 15, mx = 40, maxW = W - 2 * mx;
  const lines: string[] = [];
  for (const para of winAnsi(promptText).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) { const t = line ? line + ' ' + word : word; if (line && font.widthOfTextAtSize(t, size) > maxW) { lines.push(line); line = word; } else line = t; }
    lines.push(line);
  }
  let pg = pdf.addPage([W, 842]), y = 842 - 60;
  pg.drawText('AUFTRAG AN GEMINI (zuerst lesen)', { x: mx, y: 842 - 40, size: 15, font: bold, color: rgb(0.1, 0.1, 0.1) });
  pg.drawText('Diese Seite ist die Aufgabenstellung an dich. Die folgenden Seiten sind das Material.', { x: mx, y, size: 10, font, color: rgb(0.4, 0.4, 0.4) }); y -= 28;
  for (const ln of lines) { if (y < 50) { pg = pdf.addPage([W, 842]); y = 842 - 50; } pg.drawText(ln, { x: mx, y, size, font, color: rgb(0, 0, 0) }); y -= lh; }
  // Materialseiten
  for (let i = 0; i < imgs.length; i++) {
    const im = await pdf.embedJpg(Uint8Array.from(atob(imgs[i]), ch => ch.charCodeAt(0))), h = (im.height * W) / im.width;
    const p2 = pdf.addPage([W, h + bar]);
    p2.drawImage(im, { x: 0, y: 0, width: W, height: h });
    p2.drawRectangle({ x: 0, y: h, width: W, height: bar, color: nTask === 0 ? rgb(0.35, 0.35, 0.4) : i < nTask ? rgb(0.11, 0.31, 0.85) : rgb(0.08, 0.5, 0.24) });
    p2.drawText(nTask === 0 ? `MATERIAL - Seite ${i + 1}` : i < nTask ? `AUFGABENBLATT - Seite ${i + 1}` : `MEINE LÖSUNGEN - Seite ${i - nTask + 1}`, { x: 8, y: h + 7, size: 11, font: bold, color: rgb(1, 1, 1) });
  }
  return new File([(await pdf.save()) as BlobPart], `${name}.pdf`, { type: 'application/pdf' });
}
const toBlob = (cv: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error('blob'))), type, q));
const download = (f: File | Blob, name: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };

/** An die Gemini-App geben: 1 Seite = Bild, mehrere Seiten = ein PDF. Tablet: Teilen-Menü; PC: Zwischenablage (Bild) bzw. Download (PDF) + Website. Gibt einen Hinweistext zurück. */
export async function sendToGeminiApp(plan: Plan, title: string, promptText: string): Promise<string> {
  const { imgs, nTask } = plan, safe = title.replace(/[\\/:*?"<>|]/g, '_');
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  // Handy/Tablet: immer PDF mit Auftragsseite (Text geht beim Teilen sonst verloren); PC: mehrere Seiten → PDF, eine Seite → Bild
  const multi = imgs.length > 1 || mobile;
  const file = multi ? await makePdf(imgs, nTask, safe, promptText) : new File([Uint8Array.from(atob(imgs[0]), ch => ch.charCodeAt(0))], `${safe}.jpg`, { type: 'image/jpeg' });
  const dim = `${multi ? `PDF mit ${imgs.length} Seite(n) + Auftragsseite` : 'Bild'}, ${Math.round(file.size / 1024)} KB`;
  if (mobile && navigator.canShare?.({ files: [file] })) {
    await navigator.clipboard.writeText(promptText).catch(() => {});
    await navigator.share({ files: [file], text: 'Bearbeite den Auftrag auf Seite 1 des PDFs.' });
    return `Gesendet: ${dim}. Im Teilen-Menü die Gemini-App wählen und dort schreiben: „Bearbeite den Auftrag auf Seite 1“. Die ganze Frage steht auch im PDF (Seite 1) und liegt in der Zwischenablage.`;
  }
  let note: string;
  if (multi) {   // PC: PDF lässt sich nicht in die Zwischenablage legen → Download
    download(file, file.name); await navigator.clipboard.writeText(promptText).catch(() => {});
    note = `${dim} wurde heruntergeladen. In Gemini über „+“ hochladen oder ins Fenster ziehen. Die Frage ist in der Zwischenablage (Strg+V).`;
  } else {
    let copied = false;
    try {
      const bmp = await createImageBitmap(file), cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height; cv.getContext('2d')!.drawImage(bmp, 0, 0);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': await toBlob(cv, 'image/png') })]); copied = true;
    } catch { /* → Download */ }
    if (!copied) { download(file, file.name); await navigator.clipboard.writeText(promptText).catch(() => {}); }
    note = copied ? `(${dim}) Das Bild ist in der Zwischenablage. In Gemini (App oder Website) zuerst Strg+V. Danach „📋 Frage kopieren“ und ebenfalls einfügen.` : `${dim} heruntergeladen – in Gemini hochladen. Die Frage ist in der Zwischenablage (Strg+V).`;
  }
  if (getOpenWeb()) window.open('https://gemini.google.com/app', '_blank', 'noopener');
  return note;
}
