import Dexie, { type EntityTable } from 'dexie';
import { installTracking, trackState, uuid } from '../features/sync/track';
import type { Folder, Subject, Teacher, Doc, Page, Link, BlobRec, ReportTemplate, Report } from './schema';

class SchulDB extends Dexie {
  folders!: EntityTable<Folder, 'id'>;
  subjects!: EntityTable<Subject, 'id'>;
  teachers!: EntityTable<Teacher, 'id'>;
  docs!: EntityTable<Doc, 'id'>;
  pages!: EntityTable<Page, 'id'>;
  links!: EntityTable<Link, 'id'>;
  blobs!: EntityTable<BlobRec, 'id'>;
  templates!: EntityTable<ReportTemplate, 'id'>;
  reports!: EntityTable<Report, 'id'>;

  constructor() {
    super('schulapp');
    this.version(1).stores({
      folders: '++id, parentId',
      subjects: '++id, name',
      teachers: '++id, name',
      docs: '++id, kind, folderId, subjectId, teacherId, status, date, updatedAt, *tags',
      pages: '++id, docId, [docId+index]',
      links: '++id, fromDocId, toDocId',
      blobs: '++id',
      templates: '++id',
      reports: '++id, templateId, [year+week]',
    });
    // v2: geräteübergreifende IDs (uid) für den Cloud-Abgleich
    this.version(2).stores({
      folders: '++id, parentId, uid', subjects: '++id, name, uid', teachers: '++id, name, uid',
      docs: '++id, kind, folderId, subjectId, teacherId, status, date, updatedAt, *tags, uid',
      pages: '++id, docId, [docId+index], uid', links: '++id, fromDocId, toDocId, uid', blobs: '++id, uid',
      templates: '++id, uid', reports: '++id, templateId, [year+week], uid',
    }).upgrade(async tx => {
      trackState.suspended = true;
      try { for (const t of ['folders', 'subjects', 'teachers', 'docs', 'pages', 'links', 'blobs', 'templates', 'reports']) await tx.table(t).toCollection().modify(r => { r.uid ??= uuid(); r.mod ??= Date.now(); }); }
      finally { trackState.suspended = false; }
    });
  }
}
export const db = new SchulDB();
installTracking(db);

// Persistenten Speicher anfordern, damit der Browser IndexedDB nicht räumt.
export const requestPersistence = () => navigator.storage?.persist?.();
