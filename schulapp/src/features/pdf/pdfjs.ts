import { db } from '../../db/db';

/** pdf.js wird erst bei Bedarf geladen (hält das Haupt-Bundle klein). */
let lib: Promise<typeof import('pdfjs-dist')> | null = null;
export const pdfjs = () => (lib ??= (async () => {
  const m = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  m.GlobalWorkerOptions.workerSrc = worker;
  return m;
})());

const cache = new Map<number, Promise<import('pdfjs-dist').PDFDocumentProxy>>();
export const loadPdf = (blobId: number) => {
  if (!cache.has(blobId)) cache.set(blobId, (async () => {
    const rec = await db.blobs.get(blobId); if (!rec) throw new Error('PDF nicht gefunden');
    return (await pdfjs()).getDocument({ data: new Uint8Array(await rec.data.arrayBuffer()) }).promise;
  })());
  return cache.get(blobId)!;
};

export const PDF_SCALE = 2; // logische Einheiten pro PDF-Punkt

/** PDF speichern, Seiten anlegen, Text für die Suche extrahieren. Gibt die Doc-ID zurück. */
export async function importPdf(file: File, meta: { subjectId?: number; teacherId?: number; folderId?: number } = {}): Promise<number> {
  const bytes = await file.arrayBuffer();
  const blobId = (await db.blobs.add({ name: file.name, mime: 'application/pdf', data: new Blob([bytes], { type: 'application/pdf' }), createdAt: Date.now() })) as number;
  const pdf = await loadPdf(blobId);
  const pages: { w: number; h: number }[] = []; let text = '';
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i), vp = page.getViewport({ scale: PDF_SCALE });
    pages.push({ w: Math.round(vp.width), h: Math.round(vp.height) });
    if (text.length < 300_000) text += (await page.getTextContent()).items.map(it => ('str' in it ? it.str : '')).join(' ') + '\n';
  }
  const now = Date.now();
  const id = (await db.docs.add({ kind: 'pdf', title: file.name.replace(/\.pdf$/i, ''), ...meta, folderId: meta.folderId ?? null, tags: [], status: 'neu',
    date: new Date().toISOString().slice(0, 10), paper: 'blank', text, pdfBlobId: blobId, pageCount: pdf.numPages, createdAt: now, updatedAt: now })) as number;
  await db.pages.bulkAdd(pages.map((p, index) => ({ docId: id, index, strokes: [], shapes: [], textBoxes: [], w: p.w, h: p.h })));
  return id;
}
