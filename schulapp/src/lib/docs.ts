import { db } from '../db/db';

/** Blätter endgültig löschen (inkl. Seiten, Links, PDF-Datei und Verweise anderer Blätter). */
export async function deleteDocs(ids: number[]) {
  if (!ids.length) return;
  const set = new Set(ids);
  await db.transaction('rw', db.docs, db.pages, db.links, db.blobs, async () => {
    const docs = (await db.docs.bulkGet(ids)).filter(Boolean);
    const blobIds = docs.map(d => d!.pdfBlobId).filter((x): x is number => !!x);
    await db.pages.where('docId').anyOf(ids).delete();
    await db.links.where('fromDocId').anyOf(ids).delete();
    await db.links.where('toDocId').anyOf(ids).delete();
    await db.docs.filter(d => !!d.pairId && set.has(d.pairId)).modify(d => { delete d.pairId; });
    await db.docs.bulkDelete(ids);
    for (const b of blobIds) if (!(await db.docs.filter(d => d.pdfBlobId === b).count())) await db.blobs.delete(b);
  });
  return set.size;
}

/**
 * PDF an ein bestehendes Blatt anhängen (Notiz oder PDF-Blatt). Die Seiten werden zu einem gemeinsamen PDF zusammengesetzt;
 * bestehende Seiten, Notizen und Links bleiben unverändert. Gibt die Zahl der angehängten Seiten zurück.
 */
export async function appendPdf(docId: number, file: File): Promise<number> {
  const [{ PDFDocument }, { loadPdf, PDF_SCALE }] = await Promise.all([import('pdf-lib'), import('../features/pdf/pdfjs')]);
  const doc = await db.docs.get(docId); if (!doc) throw new Error('Blatt nicht gefunden');
  const add = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const oldBlobId = doc.pdfBlobId; let base: import('pdf-lib').PDFDocument, baseCount = 0;
  if (doc.kind === 'pdf' && oldBlobId) { base = await PDFDocument.load(await (await db.blobs.get(oldBlobId))!.data.arrayBuffer(), { ignoreEncryption: true }); baseCount = base.getPageCount(); }
  else base = await PDFDocument.create();
  for (const p of await base.copyPages(add, add.getPageIndices())) base.addPage(p);
  const bytes = await base.save();
  const blobId = (await db.blobs.add({ name: `${doc.title}.pdf`, mime: 'application/pdf', data: new Blob([bytes as BlobPart], { type: 'application/pdf' }), createdAt: Date.now() })) as number;
  const pdf = await loadPdf(blobId); let text = ''; const dims: { w: number; h: number }[] = [];
  for (let i = baseCount + 1; i <= pdf.numPages; i++) {
    const pg = await pdf.getPage(i), vp = pg.getViewport({ scale: PDF_SCALE }); dims.push({ w: Math.round(vp.width), h: Math.round(vp.height) });
    if (text.length < 200_000) text += (await pg.getTextContent()).items.map(it => ('str' in it ? it.str : '')).join(' ') + '\n';
  }
  const old = await db.pages.where('docId').equals(docId).sortBy('index'), now = Date.now();
  await db.transaction('rw', db.docs, db.pages, db.blobs, async () => {
    if (doc.kind === 'note') for (const p of old) await db.pages.update(p.id!, { srcPage: 0, paper: p.paper ?? doc.paper });   // Notizseiten bleiben Leerseiten mit ihrem Papier
    await db.pages.bulkAdd(dims.map((d, i) => ({ docId, index: old.length + i, strokes: [], shapes: [], textBoxes: [], w: d.w, h: d.h, srcPage: baseCount + 1 + i })));
    await db.docs.update(docId, { kind: 'pdf', pdfBlobId: blobId, pageCount: old.length + dims.length, text: (doc.text ?? '') + (doc.text ? '\n' : '') + text, updatedAt: now });
    if (oldBlobId && !(await db.docs.filter(d => d.pdfBlobId === oldBlobId).count())) await db.blobs.delete(oldBlobId);
  });
  return dims.length;
}
