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
