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
    ? `Du bekommst ${nTask + nOwn} Bilder. Die ersten ${nTask} Bild(er) sind das Aufgabenblatt (die Aufgaben), die letzten ${nOwn} Bild(er) sind meine handschriftliche Bearbeitung dazu (zusammenhängend über mehrere Seiten). Beurteile meine Lösungen zu den Aufgaben. Löse die Aufgaben dafür selbst und vergleiche mit meinen Antworten. (Falls die Seiten als EIN Bild untereinander kommen, sind sie durch beschriftete Balken „AUFGABENBLATT“ bzw. „MEINE LÖSUNGEN“ getrennt.)\n\n`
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
    // Mehrere Seiten → ein Bild untereinander (mit Balken-Beschriftung), damit ein einziges Strg+V reicht
    const bmps = await Promise.all(files.map(f => createImageBitmap(f)));
    const bar = bmps.length > 1 ? 56 : 0, W = Math.max(...bmps.map(b => b.width)), H = bmps.reduce((h, b) => h + b.height + bar, 0);
    if (H > 16000) throw new Error('zu groß → Download');
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    let y = 0;
    bmps.forEach((b, i) => {
      if (bar) { g.fillStyle = i < nTask ? '#1d4ed8' : '#15803d'; g.fillRect(0, y, W, bar); g.fillStyle = '#fff'; g.font = 'bold 30px sans-serif'; g.textBaseline = 'middle';
        g.fillText(i < nTask ? `AUFGABENBLATT – Seite ${i + 1}` : `MEINE LÖSUNGEN – Seite ${i - nTask + 1}`, 20, y + bar / 2); y += bar; }
      g.drawImage(b, 0, y); y += b.height; b.close();
    });
    const png = await new Promise<Blob>((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error('png'))), 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]); copied = true;
  } catch { /* Zwischenablage nicht verfügbar → Download */ }
  if (!copied) { for (const f of files) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } await navigator.clipboard.writeText(promptText).catch(() => {}); }
  if (getOpenWeb()) window.open('https://gemini.google.com/app', '_blank', 'noopener');
  return copied ? `${files.length > 1 ? 'Alle Seiten sind als EIN Bild' : 'Das Bild ist'} in der Zwischenablage. In Gemini (App oder Website) zuerst Strg+V. Danach „📋 Frage kopieren“ und ebenfalls einfügen.`
    : 'Bild(er) heruntergeladen – in Gemini hineinziehen bzw. über „+“ hochladen (erst Aufgaben, dann Lösungen). Die Frage ist in der Zwischenablage (Strg+V).';
}
