import { db } from '../../db/db';
import type { Doc, Page, PageContent } from '../../db/schema';
import { renderPageJpeg } from './render';
import { KINDS, MODES, type Kind, type Mode } from './gemini';

export const loadPrefs = (): { mode: Mode; kind: Kind } => {
  const m = localStorage.getItem('ai.mode') as Mode, k = localStorage.getItem('ai.kind') as Kind;
  return { mode: m in MODES ? m : 'check', kind: k in KINDS ? k : 'auto' };
};
export const savePrefs = (p: Partial<{ mode: Mode; kind: Kind }>) => { if (p.mode) localStorage.setItem('ai.mode', p.mode); if (p.kind) localStorage.setItem('ai.kind', p.kind); };

export interface Plan { imgs: string[]; nTask: number; nOwn: number }
const asContent = (p: Page): PageContent => ({ strokes: p.strokes, shapes: p.shapes, textBoxes: p.textBoxes, images: p.images ?? [] });

/** Bilder in Reihenfolge: [Aufgabenseiten…, meine Seiten…]. Ohne Angabe: Lösungsblatt → zugehöriges Arbeitsblatt (alle Seiten), sonst nur die Seite selbst. */
export async function buildPlan(doc: Doc, page: Page, content: PageContent, opts: { task?: { doc: Doc; from: number; to: number } | null; ownTo?: number } = {}): Promise<Plan> {
  let task = opts.task;
  if (task === undefined && doc.role === 'loesung' && doc.pairId) {
    const d = await db.docs.get(doc.pairId); if (d) task = { doc: d, from: 1, to: Math.min(d.pageCount, 8) };
  }
  const imgs: string[] = []; let nTask = 0;
  if (task) {
    const tps = (await db.pages.where('docId').equals(task.doc.id!).sortBy('index')).filter(x => x.index >= task!.from - 1 && x.index <= task!.to - 1);
    if (!tps.length) throw new Error('Aufgabenblatt: Seiten nicht gefunden.');
    for (const tp of tps) imgs.push(await renderPageJpeg(task.doc, tp, asContent(tp)));
    nTask = tps.length;
  }
  const own = (await db.pages.where('docId').equals(doc.id!).sortBy('index')).filter(x => x.index >= page.index && x.index <= (opts.ownTo ?? page.index + 1) - 1);
  for (const p of own) imgs.push(await renderPageJpeg(doc, p, p.id === page.id ? content : asContent(p)));
  if (imgs.length > 8) throw new Error('Maximal 8 Seiten auf einmal.');
  return { imgs, nTask, nOwn: own.length || 1 };
}

export function buildPrompt(o: { mode: Mode; kind: Kind; extra?: string; subject?: string; title: string; plan: Plan }): string {
  const { mode, kind, extra, subject, title, plan: { nTask, nOwn } } = o;
  const prefix = nTask
    ? `Du bekommst ${nTask + nOwn} Bilder. Die ersten ${nTask} Bild(er) sind das Aufgabenblatt (die Aufgaben), die letzten ${nOwn} Bild(er) sind meine handschriftliche Bearbeitung dazu (zusammenhängend über mehrere Seiten). Beurteile meine Lösungen zu den Aufgaben. Löse die Aufgaben dafür selbst und vergleiche mit meinen Antworten.\n\n`
    : nOwn > 1 ? `Du bekommst ${nOwn} aufeinanderfolgende Seiten, die zusammengehören.\n\n` : '';
  const kindText = (mode === 'check' || mode === 'solution' ? `\n\nAufgabenart (hat Vorrang vor dem Zeilenformat oben, falls es sich widerspricht): ${KINDS[kind].text}` : '') + (subject ? `\n\nFach: ${subject}.` : '');
  return prefix + MODES[mode] + kindText + (extra?.trim() ? `\n\nZusätzliche Frage/Hinweis von mir: ${extra.trim()}` : '') + `\n\nThema/Titel: ${title}.`;
}

/** Bilder + Frage an die Gemini-App geben (Teilen-Menü auf dem Tablet; Zwischenablage/Download + Website am PC). Gibt einen Hinweistext zurück. */
export async function sendToGeminiApp(plan: Plan, title: string, promptText: string): Promise<string> {
  const { imgs, nTask } = plan;
  const files = imgs.map((b64, i) => new File([Uint8Array.from(atob(b64), ch => ch.charCodeAt(0))],
    `${imgs.length > 1 ? (i < nTask ? `Aufgaben-${i + 1}` : `Loesungen-${i - nTask + 1}`) : title.replace(/[\\/:*?"<>|]/g, '_')}.jpg`, { type: 'image/jpeg' }));
  // Teilen-Menü nur auf Handy/Tablet (dort gibt es die Gemini-App); am PC bietet Windows/macOS keine Gemini-App an
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  if (mobile && navigator.canShare?.({ files })) {
    await navigator.share({ files, text: promptText });
    return 'Im Teilen-Menü die Gemini-App wählen. Die Frage ist schon als Text dabei.';
  }
  let copied = false;
  try {
    if (files.length > 1) throw new Error('mehrere Bilder → Download');
    const bmp = await createImageBitmap(files[0]), cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height;
    cv.getContext('2d')!.drawImage(bmp, 0, 0);
    const png = await new Promise<Blob>((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error('png'))), 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]); copied = true;
  } catch { /* Zwischenablage nicht verfügbar → Download */ }
  if (!copied) { for (const f of files) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } await navigator.clipboard.writeText(promptText).catch(() => {}); }
  window.open('https://gemini.google.com/app', '_blank', 'noopener');
  return copied ? 'Bild ist in der Zwischenablage. In Gemini zuerst Strg+V (Bild einfügen). Danach „📋 Frage kopieren“ und ebenfalls einfügen.'
    : 'Bild(er) heruntergeladen – in Gemini hineinziehen bzw. über „+“ hochladen (erst Aufgaben, dann Lösungen). Die Frage ist in der Zwischenablage (Strg+V).';
}
