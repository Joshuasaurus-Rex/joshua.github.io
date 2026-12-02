import Dexie from 'dexie';
import type { Dexie as DexieType } from 'dexie';

export const SYNC_TABLES = ['blobs', 'folders', 'subjects', 'teachers', 'templates', 'docs', 'pages', 'links', 'reports'] as const;
export type TName = (typeof SYNC_TABLES)[number];

/** Eigene kleine DB für Sync-Zustand (getrennt, damit Hooks sie ohne Transaktions-Probleme beschreiben können). */
export interface DirtyRec { key: string; table: TName; uid: string; deleted: boolean; at: number }
class SyncDB extends Dexie {
  dirty!: Dexie.Table<DirtyRec, string>;
  constructor() { super('schulapp-sync'); this.version(1).stores({ dirty: 'key, table' }); }
}
export const syncDb = new SyncDB();

/** Während des Migrationsschritts sollen Hooks nichts markieren. */
export const trackState = { suspended: false };
export const uuid = () => crypto.randomUUID();

const markDirty = (table: TName, uid: string | undefined, deleted: boolean) => {
  if (!uid || trackState.suspended) return;
  syncDb.dirty.put({ key: `${table}:${uid}`, table, uid, deleted, at: Date.now() }).then(() => window.dispatchEvent(new Event('schulapp-dirty'))).catch(() => {});
};

/**
 * Hooks: vergeben uid/mod bei neuen Zeilen, aktualisieren mod bei Änderungen und merken sich Änderungen/Löschungen.
 * Zeilen, die vom Abgleich selbst geschrieben werden, tragen die Markierung __remote und werden nicht erneut hochgeladen.
 */
export function installTracking(db: DexieType) {
  for (const t of SYNC_TABLES) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const table = db.table(t) as any;
    table.hook('creating', (_pk: unknown, obj: Record<string, unknown>) => {
      if (obj.__remote) { delete obj.__remote; return; }
      obj.uid ??= uuid(); obj.mod = Date.now(); markDirty(t, obj.uid as string, false);
    });
    table.hook('updating', (mods: Record<string, unknown>, _pk: unknown, obj: Record<string, unknown>) => {
      if (trackState.suspended) return;
      if (mods.__remote) return { __remote: undefined };
      const uid = (obj.uid as string | undefined) ?? uuid();
      markDirty(t, uid, false);
      return obj.uid ? { mod: Date.now() } : { uid, mod: Date.now() };
    });
    table.hook('deleting', (_pk: unknown, obj: Record<string, unknown>) => markDirty(t, obj.uid as string | undefined, true));
  }
}

/** Nach „Alles ersetzen" (clear() löst keine Delete-Hooks aus): alle bisherigen Zeilen als gelöscht vormerken. */
export async function markAllDeleted(db: DexieType) {
  for (const t of SYNC_TABLES) for (const r of await db.table(t).toArray()) if (r.uid) await syncDb.dirty.put({ key: `${t}:${r.uid}`, table: t, uid: r.uid, deleted: true, at: Date.now() });
}
/** Erste Anmeldung: den gesamten lokalen Bestand zum Hochladen vormerken. */
export async function markAllDirty(db: DexieType) {
  for (const t of SYNC_TABLES) for (const r of await db.table(t).toArray()) if (r.uid) await syncDb.dirty.put({ key: `${t}:${r.uid}`, table: t, uid: r.uid, deleted: false, at: Date.now() });
}
