import { create } from 'zustand';
import { db } from '../../db/db';
import { SYNC_TABLES, markAllDirty, syncDb, type TName } from './track';
import { SyncError, downloadBlob, getCfg, getSession, pullRecords, pushRecords, uploadBlob, type RemoteRec } from './cloud';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type TableRef = Partial<Record<string, TName>>;

/** Welche Felder auf andere Tabellen zeigen (lokal numerische ID, in der Cloud die uid). */
const REFS: Record<TName, TableRef> = {
  blobs: {}, folders: { parentId: 'folders' }, subjects: {}, teachers: {}, templates: { blobId: 'blobs' },
  docs: { folderId: 'folders', subjectId: 'subjects', teacherId: 'teachers', pdfBlobId: 'blobs', pairId: 'docs' },
  pages: { docId: 'docs' }, links: { fromDocId: 'docs', toDocId: 'docs' }, reports: { templateId: 'templates' },
};
const REQUIRED = new Set(['pages.docId', 'links.fromDocId', 'templates.blobId']);   // ohne Ziel ist die Zeile unbrauchbar
const tbl = (t: TName) => db.table(t) as import('dexie').Table<Row, number>;

export interface SyncState { status: 'off' | 'idle' | 'syncing' | 'ok' | 'offline' | 'error'; last: number; error: string; set: (p: Partial<SyncState>) => void }
export const useSync = create<SyncState>(set => ({ status: 'off', last: Number(localStorage.getItem('sync.last') ?? 0), error: '', set: p => set(p) }));

const cursorKey = () => `sync.cursor.${getSession()?.userId}`;
const blobKey = () => `sync.blobs.${getSession()?.userId}`;

async function maps() {
  const idToUid = {} as Record<TName, Map<number, string>>, uidToId = {} as Record<TName, Map<string, number>>;
  for (const t of SYNC_TABLES) { idToUid[t] = new Map(); uidToId[t] = new Map(); for (const r of await tbl(t).toArray()) if (r.uid) { idToUid[t].set(r.id!, r.uid); uidToId[t].set(r.uid, r.id!); } }
  return { idToUid, uidToId };
}
type Maps = Awaited<ReturnType<typeof maps>>;

function toRemote(t: TName, row: Row, m: Maps): Row {
  const { id: _id, data: _data, ...rest } = row; const out: Row = { ...rest };
  for (const [k, target] of Object.entries(REFS[t])) if (typeof out[k] === 'number' && out[k] !== 0) out[k] = m.idToUid[target!].get(out[k]) ?? null;
  if (t === 'pages' && Array.isArray(out.images)) out.images = out.images.map((i: Row) => ({ ...i, blobId: m.idToUid.blobs.get(i.blobId) ?? null }));
  return out;
}
function fromRemote(t: TName, data: Row, m: Maps): Row | null {
  const out: Row = { ...data };
  for (const [k, target] of Object.entries(REFS[t])) {
    const v = out[k];
    if (typeof v === 'string') { const id = m.uidToId[target!].get(v); if (id == null) { if (REQUIRED.has(`${t}.${k}`)) return null; out[k] = k === 'folderId' || k === 'parentId' ? null : undefined; } else out[k] = id; }
    else if (v === null && REQUIRED.has(`${t}.${k}`)) return null;
  }
  if (t === 'pages' && Array.isArray(out.images)) out.images = out.images.map((i: Row) => ({ ...i, blobId: typeof i.blobId === 'string' ? m.uidToId.blobs.get(i.blobId) ?? 0 : i.blobId })).filter((i: Row) => i.blobId);
  return out;
}

/** Remote-Änderungen einspielen (neuere Änderung gewinnt, Löschungen nur wenn lokal nicht neuer). */
async function applyRemote(recs: RemoteRec[]) {
  const m = await maps(); let changed = false;
  for (const t of SYNC_TABLES) {
    // Arbeitsblätter vor Lösungsblättern, damit pairId aufgelöst werden kann
    const list = recs.filter(r => r.table_name === t); if (t === 'docs') list.sort((a, b) => Number(!!a.data?.pairId) - Number(!!b.data?.pairId));
    for (const rec of list) {
      const local = await tbl(t).where('uid').equals(rec.uid).first();
      if (rec.deleted) {
        if (local && (local.mod ?? 0) <= rec.modified) { await tbl(t).delete(local.id!); m.uidToId[t].delete(rec.uid); changed = true; }
        else if (local) await syncDb.dirty.put({ key: `${t}:${rec.uid}`, table: t, uid: rec.uid, deleted: false, at: Date.now() });   // lokal neuer → wieder hochladen
        continue;
      }
      if (local && (local.mod ?? 0) >= rec.modified) continue;
      const obj = fromRemote(t, rec.data, m); if (!obj) continue;
      obj.uid = rec.uid; obj.mod = rec.modified;
      if (t === 'blobs') { try { obj.data = await downloadBlob(rec.uid); } catch (e) { if (e instanceof SyncError && e.status === 404) continue; throw e; } await syncDb.dirty.delete(`blobs:${rec.uid}`); }
      obj.__remote = true;
      if (local) { await tbl(t).put({ ...obj, id: local.id } as Row); } else { m.uidToId[t].set(rec.uid, (await tbl(t).add(obj)) as number); }
      changed = true;
    }
  }
  return changed;
}

async function pushDirty() {
  const dirty = await syncDb.dirty.toArray(); if (!dirty.length) return;
  const m = await maps(), uploaded = new Set<string>(JSON.parse(localStorage.getItem(blobKey()) ?? '[]'));
  let batch: Parameters<typeof pushRecords>[0] = [], size = 0; const doneKeys: { key: string; at: number }[] = [];
  const flush = async () => { await pushRecords(batch); batch = []; size = 0; await syncDb.transaction('rw', syncDb.dirty, async () => { for (const d of doneKeys) { const cur = await syncDb.dirty.get(d.key); if (cur && cur.at <= d.at) await syncDb.dirty.delete(d.key); } }); doneKeys.length = 0; };
  for (const d of dirty) {
    if (d.deleted) { batch.push({ table_name: d.table, uid: d.uid, data: {}, modified: Date.now(), deleted: true }); doneKeys.push({ key: d.key, at: d.at }); }
    else {
      const row = await tbl(d.table).where('uid').equals(d.uid).first();
      if (!row) { await syncDb.dirty.delete(d.key); continue; }
      if (d.table === 'blobs' && !uploaded.has(d.uid)) { await uploadBlob(d.uid, row.data as Blob); uploaded.add(d.uid); localStorage.setItem(blobKey(), JSON.stringify([...uploaded])); }
      const data = toRemote(d.table, row, m); batch.push({ table_name: d.table, uid: d.uid, data, modified: row.mod ?? Date.now(), deleted: false }); size += JSON.stringify(data).length; doneKeys.push({ key: d.key, at: d.at });
    }
    if (size > 1_500_000 || batch.length >= 100) await flush();
  }
  if (batch.length) await flush();
}

let running: Promise<void> | null = null;
/** Ein kompletter Abgleich: erst holen, dann hochladen. */
export function syncNow(): Promise<void> {
  if (running) return running;
  const st = useSync.getState();
  running = (async () => {
    if (!getCfg() || !getSession()) { st.set({ status: 'off' }); return; }
    st.set({ status: 'syncing', error: '' });
    try {
      if (!localStorage.getItem(`sync.init.${getSession()!.userId}`)) { await markAllDirty(db); localStorage.setItem(`sync.init.${getSession()!.userId}`, '1'); }
      const cur = localStorage.getItem(cursorKey()) ?? '';
      const recs = await pullRecords(cur);
      const changed = await applyRemote(recs);
      if (recs.length) localStorage.setItem(cursorKey(), recs.reduce((a, r) => (r.server_ts > a ? r.server_ts : a), cur));
      await pushDirty();
      const now = Date.now(); localStorage.setItem('sync.last', String(now));
      st.set({ status: 'ok', last: now, error: '' });
      if (changed) window.dispatchEvent(new Event('schulapp-synced'));
    } catch (e) {
      const err = e as SyncError;
      st.set({ status: err.offline ? 'offline' : 'error', error: err.message || String(e) });
    }
  })().finally(() => { running = null; });
  return running;
}

/** Automatisch: beim Start, nach Änderungen (verzögert), beim Wieder-Online/Sichtbarwerden und alle 2 Minuten. */
export function startAutoSync() {
  let t: ReturnType<typeof setTimeout> | undefined;
  const soon = (ms: number) => { clearTimeout(t); t = setTimeout(() => { if (navigator.onLine && getSession()) syncNow(); }, ms); };
  const vis = () => document.visibilityState === 'visible' && soon(500);
  window.addEventListener('schulapp-dirty', () => soon(4000)); window.addEventListener('online', () => soon(500)); document.addEventListener('visibilitychange', vis);
  const iv = setInterval(() => document.visibilityState === 'visible' && soon(100), 120_000);
  useSync.getState().set({ status: getCfg() && getSession() ? 'idle' : 'off' }); soon(800);
  return () => { clearTimeout(t); clearInterval(iv); document.removeEventListener('visibilitychange', vis); };
}
