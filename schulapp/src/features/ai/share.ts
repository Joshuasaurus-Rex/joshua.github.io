import { db } from '../../db/db';
import type { Doc, Page, PageContent } from '../../db/schema';
import { renderPageJpeg } from './render';
import { KINDS, MODES, type Kind, type Mode } from './gemini';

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
export async function buildPlan(doc: Doc, page: Page, content: PageContent, opts: { task?: { doc: Doc; from: number; to: number } | null; ownFrom?: number; ownTo?: number; width?: number; quality?: number } = {}): Promise<Plan> {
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

/** Mehrere Seiten → EIN PDF (jede Seite bleibt in voller Auflösung; Gemini liest PDFs seitenweise). Oben pro Seite ein beschrifteter Balken. */
async function makePdf(imgs: string[], nTask: number, name: string): Promise<File> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create(), font = await pdf.embedFont(StandardFonts.HelveticaBold), W = 595, bar = 22;
  for (let i = 0; i < imgs.length; i++) {
    const im = await pdf.embedJpg(Uint8Array.from(atob(imgs[i]), ch => ch.charCodeAt(0))), h = (im.height * W) / im.width;
    const pg = pdf.addPage([W, h + bar]);
    pg.drawImage(im, { x: 0, y: 0, width: W, height: h });
    pg.drawRectangle({ x: 0, y: h, width: W, height: bar, color: i < nTask ? rgb(0.11, 0.31, 0.85) : rgb(0.08, 0.5, 0.24) });
    pg.drawText(i < nTask ? `AUFGABENBLATT - Seite ${i + 1}` : `MEINE LÖSUNGEN - Seite ${i - nTask + 1}`, { x: 8, y: h + 7, size: 11, font, color: rgb(1, 1, 1) });
  }
  return new File([(await pdf.save()) as BlobPart], `${name}.pdf`, { type: 'application/pdf' });
}
const toBlob = (cv: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error('blob'))), type, q));
const download = (f: File | Blob, name: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };

/** An die Gemini-App geben: 1 Seite = Bild, mehrere Seiten = ein PDF. Tablet: Teilen-Menü; PC: Zwischenablage (Bild) bzw. Download (PDF) + Website. Gibt einen Hinweistext zurück. */
export async function sendToGeminiApp(plan: Plan, title: string, promptText: string): Promise<string> {
  const { imgs, nTask } = plan, safe = title.replace(/[\\/:*?"<>|]/g, '_');
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  const multi = imgs.length > 1;
  const file = multi ? await makePdf(imgs, nTask, safe) : new File([Uint8Array.from(atob(imgs[0]), ch => ch.charCodeAt(0))], `${safe}.jpg`, { type: 'image/jpeg' });
  const dim = `${multi ? `PDF mit ${imgs.length} Seiten` : 'Bild'}, ${Math.round(file.size / 1024)} KB`;
  if (mobile && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], text: promptText });
    return `Gesendet: ${dim}. Im Teilen-Menü die Gemini-App wählen. Die Frage ist als Text dabei – fehlt sie, im 🤖-Dialog „📋 Frage kopieren“ und einfügen.`;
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
