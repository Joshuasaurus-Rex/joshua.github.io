import { strFromU8, strToU8, unzip, zip, type Zippable } from 'fflate';
import { db } from '../../db/db';
import { markAllDeleted } from '../sync/track';

const VERSION = 1;
const KEY = 'lastBackup';
export const lastBackup = () => Number(localStorage.getItem(KEY) ?? 0);

/** Alles (Metadaten, Seiten, PDFs, Vorlagen) in eine ZIP: backup.json + blobs/<id>. */
export async function exportBackup(): Promise<Blob> {
  const [folders, subjects, teachers, docs, pages, links, templates, reports, blobs] = await Promise.all([
    db.folders.toArray(), db.subjects.toArray(), db.teachers.toArray(), db.docs.toArray(), db.pages.toArray(), db.links.toArray(), db.templates.toArray(), db.reports.toArray(), db.blobs.toArray()]);
  const files: Zippable = {};
  for (const b of blobs) files[`blobs/${b.id}`] = [new Uint8Array(await b.data.arrayBuffer()), { level: 0 }]; // PDFs/JPEGs sind schon komprimiert
  files['backup.json'] = strToU8(JSON.stringify({
    app: 'schulapp', version: VERSION, exportedAt: new Date().toISOString(),
    data: { folders, subjects, teachers, docs, pages, links, templates, reports },
    blobs: blobs.map(({ id, name, mime, createdAt }) => ({ id, name, mime, createdAt })),
  }));
  const out = await new Promise<Uint8Array>((res, rej) => zip(files, { level: 6 }, (e, d) => (e ? rej(e) : res(d))));
  localStorage.setItem(KEY, String(Date.now()));
  return new Blob([out as BlobPart], { type: 'application/zip' });
}

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const strip = ({ id: _id, uid: _u, mod: _m, ...r }: Row) => r;   // Import bekommt neue uid (sonst Kollision mit Abgleich)

/** merge: bestehende Daten bleiben, Import wird (mit neuen IDs) hinzugefügt. replace: vorher alles löschen. */
export async function importBackup(file: File, mode: 'merge' | 'replace'): Promise<{ docs: number }> {
  const bytes0 = new Uint8Array(await file.arrayBuffer());
  const files = await new Promise<Record<string, Uint8Array>>((res, rej) => unzip(bytes0, (e, d) => (e ? rej(new Error('ZIP-Datei ist beschädigt.')) : res(d))));
  if (!files['backup.json']) throw new Error('Keine gültige SchulApp-Sicherung (backup.json fehlt).');
  const m = JSON.parse(strFromU8(files['backup.json']));
  if (m.app !== 'schulapp') throw new Error('Diese Datei stammt nicht aus der SchulApp.');
  if (m.version > VERSION) throw new Error('Sicherung stammt aus einer neueren App-Version. Bitte App aktualisieren.');
  const d = m.data as Record<string, Row[]>;

  if (mode === 'replace') await markAllDeleted(db);   // damit der Cloud-Abgleich die alten Daten löscht statt zurückzuspielen
  await db.transaction('rw', db.tables, async () => {
    if (mode === 'replace') await Promise.all(db.tables.map(t => t.clear()));
    const blob = new Map<number, number>(), folder = new Map<number, number>(), subj = new Map<number, number>(), teach = new Map<number, number>(),
      tpl = new Map<number, number>(), doc = new Map<number, number>();
    const opt = (map: Map<number, number>, v?: number) => (v == null ? v : map.get(v));

    for (const b of m.blobs as Row[]) {
      const bytes = files[`blobs/${b.id}`]; if (!bytes) continue;
      blob.set(b.id, (await db.blobs.add({ name: b.name, mime: b.mime, createdAt: b.createdAt, data: new Blob([bytes as BlobPart], { type: b.mime }) })) as number);
    }
    const existing = mode === 'merge' ? { s: await db.subjects.toArray(), t: await db.teachers.toArray() } : { s: [], t: [] };
    for (const s of d.subjects ?? []) { const ex = existing.s.find(x => x.name === s.name); subj.set(s.id, ex ? ex.id! : (await db.subjects.add(strip(s) as never)) as number); }
    for (const t of d.teachers ?? []) { const ex = existing.t.find(x => x.name === t.name); teach.set(t.id, ex ? ex.id! : (await db.teachers.add(strip(t) as never)) as number); }
    for (const f of d.folders ?? []) folder.set(f.id, (await db.folders.add({ ...strip(f), parentId: null } as never)) as number);
    for (const f of d.folders ?? []) if (f.parentId != null) await db.folders.update(folder.get(f.id)!, { parentId: folder.get(f.parentId) ?? null });
    for (const t of d.templates ?? []) tpl.set(t.id, (await db.templates.add({ ...strip(t), blobId: blob.get(t.blobId) } as never)) as number);
    for (const x of d.docs ?? []) doc.set(x.id, (await db.docs.add({ ...strip(x), folderId: x.folderId == null ? null : folder.get(x.folderId) ?? null,
      subjectId: opt(subj, x.subjectId), teacherId: opt(teach, x.teacherId), pdfBlobId: opt(blob, x.pdfBlobId) } as never)) as number);
    await db.pages.bulkAdd((d.pages ?? []).filter(p => doc.has(p.docId)).map(p => ({ ...strip(p), docId: doc.get(p.docId)! })) as never[]);
    await db.links.bulkAdd((d.links ?? []).filter(l => doc.has(l.fromDocId)).map(l => ({ ...strip(l), fromDocId: doc.get(l.fromDocId)!, toDocId: opt(doc, l.toDocId) })) as never[]);
    await db.reports.bulkAdd((d.reports ?? []).filter(r => tpl.has(r.templateId)).map(r => ({ ...strip(r), templateId: tpl.get(r.templateId)! })) as never[]);
  });
  return { docs: (d.docs ?? []).length };
}
