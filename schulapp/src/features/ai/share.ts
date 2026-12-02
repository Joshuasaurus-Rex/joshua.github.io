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
  const { mode, kind, extra, subject, title, plan: { nTask, nOwn }, stitched, filled } = o;
  const prefix = stitched && nTask + nOwn > 1
    ? `Du bekommst EIN Bild mit ${nTask + nOwn} Seite(n) untereinander, getrennt durch beschriftete Balken.${nTask ? ` Die ersten ${nTask} Seite(n) („AUFGABENBLATT“) sind die Aufgaben, die folgenden ${nOwn} („MEINE LÖSUNGEN“) sind meine handschriftliche Bearbeitung dazu. Beurteile meine Lösungen zu den Aufgaben. Löse die Aufgaben dafür selbst und vergleiche mit meinen Antworten.` : ' Sie gehören zusammen.'}\n\n`
    : nTask
      ? `Du bekommst ${nTask + nOwn} Bilder. Die ersten ${nTask} Bild(er) sind das Aufgabenblatt (die Aufgaben), die letzten ${nOwn} Bild(er) sind meine handschriftliche Bearbeitung dazu (zusammenhängend über mehrere Seiten). Beurteile meine Lösungen zu den Aufgaben. Löse die Aufgaben dafür selbst und vergleiche mit meinen Antworten.\n\n`
      : nOwn > 1 ? `Du bekommst ${nOwn} aufeinanderfolgende Seiten, die zusammengehören.\n\n` : '';
  const kindText = (mode === 'check' || mode === 'solution' ? `\n\nAufgabenart (hat Vorrang vor dem Zeilenformat oben, falls es sich widerspricht): ${KINDS[kind].text}` : '') + (subject ? `\n\nFach: ${subject}.` : '');
  const filledText = filled && !nTask ? 'Das ist ein Arbeitsblatt: Die Aufgaben sind gedruckt, meine Antworten habe ich handschriftlich direkt auf das Blatt geschrieben. Beurteile meine handschriftlichen Antworten zu den gedruckten Aufgaben.\n\n' : '';
  return filledText + prefix + MODES[mode] + kindText + (extra?.trim() ? `\n\nZusätzliche Frage/Hinweis von mir: ${extra.trim()}` : '') + `\n\nThema/Titel: ${title}.`;
}

/** Alle Seiten untereinander zu EINEM Bild (mit Balken „AUFGABENBLATT“/„MEINE LÖSUNGEN“), damit Apps, die nur ein Bild annehmen, alles bekommen. */
async function stitch(imgs: string[], nTask: number): Promise<HTMLCanvasElement | null> {
  const bmps = await Promise.all(imgs.map(b64 => createImageBitmap(new Blob([Uint8Array.from(atob(b64), ch => ch.charCodeAt(0))], { type: 'image/jpeg' }))));
  const bar = bmps.length > 1 ? 56 : 0, W = Math.max(...bmps.map(b => b.width)), H = bmps.reduce((h, b) => h + b.height + bar, 0);
  if (H > 16000) { bmps.forEach(b => b.close()); return null; }
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  let y = 0;
  bmps.forEach((b, i) => {
    if (bar) { g.fillStyle = i < nTask ? '#1d4ed8' : '#15803d'; g.fillRect(0, y, W, bar); g.fillStyle = '#fff'; g.font = 'bold 30px sans-serif'; g.textBaseline = 'middle';
      g.fillText(i < nTask ? `AUFGABENBLATT – Seite ${i + 1}` : `MEINE LÖSUNGEN – Seite ${i - nTask + 1}`, 20, y + bar / 2); y += bar; }
    g.drawImage(b, 0, y); y += b.height; b.close();
  });
  return cv;
}
const toBlob = (cv: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error('blob'))), type, q));
const download = (f: File | Blob, name: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };

/** Bilder + Frage an die Gemini-App geben (Teilen-Menü auf dem Tablet; Zwischenablage/Download + Website am PC). Gibt einen Hinweistext zurück. */
export async function sendToGeminiApp(plan: Plan, title: string, promptText: string): Promise<string> {
  const { imgs, nTask } = plan, safe = title.replace(/[\\/:*?"<>|]/g, '_');
  const cv = await stitch(imgs, nTask);          // null → zu groß, dann einzelne Dateien
  // Teilen-Menü nur auf Handy/Tablet (dort gibt es die Gemini-App); am PC bietet Windows/macOS keine Gemini-App an
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  const files = cv
    ? [imgs.length === 1 ? new File([Uint8Array.from(atob(imgs[0]), ch => ch.charCodeAt(0))], `${safe}.jpg`, { type: 'image/jpeg' })   // eine Seite: Original ohne erneute Kompression
      : new File([await toBlob(cv, 'image/jpeg', 0.95)], `${safe}.jpg`, { type: 'image/jpeg' })]
    : imgs.map((b64, i) => new File([Uint8Array.from(atob(b64), ch => ch.charCodeAt(0))], i < nTask ? `Aufgaben-${i + 1}.jpg` : `Loesungen-${i - nTask + 1}.jpg`, { type: 'image/jpeg' }));
  const kb = Math.round(files.reduce((n, f) => n + f.size, 0) / 1024), dim = cv ? `${cv.width}×${cv.height} px, ${kb} KB` : `${kb} KB`;
  if (mobile && navigator.canShare?.({ files })) {
    await navigator.share({ files, text: promptText });
    return `Gesendet: ${dim}. Im Teilen-Menü die Gemini-App wählen. ${imgs.length > 1 ? 'Alle Seiten sind in EINEM Bild. ' : ''}${imgs.length > 2 ? '⚠ Bei mehr als 2 Seiten wird die Schrift klein – dann besser „🤖 Prüfen“ (einzelne Bilder). ' : ''}Die Frage ist als Text dabei – fehlt sie, im 🤖-Dialog „📋 Frage kopieren“ und einfügen.`;
  }
  let copied = false;
  try {
    if (!cv) throw new Error('zu groß → Download');
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': await toBlob(cv, 'image/png') })]); copied = true;
  } catch { /* Zwischenablage nicht verfügbar → Download */ }
  if (!copied) { files.forEach(f => download(f, f.name)); await navigator.clipboard.writeText(promptText).catch(() => {}); }
  if (getOpenWeb()) window.open('https://gemini.google.com/app', '_blank', 'noopener');
  return copied ? `(${dim}) ${imgs.length > 1 ? 'Alle Seiten sind als EIN Bild' : 'Das Bild ist'} in der Zwischenablage.${imgs.length > 2 ? ' ⚠ Bei mehr als 2 Seiten wird die Schrift klein – besser „🤖 Prüfen“ (einzelne Bilder).' : ''} In Gemini (App oder Website) zuerst Strg+V. Danach „📋 Frage kopieren“ und ebenfalls einfügen.`
    : 'Bild(er) heruntergeladen – in Gemini hineinziehen bzw. über „+“ hochladen. Die Frage ist in der Zwischenablage (Strg+V).';
}
