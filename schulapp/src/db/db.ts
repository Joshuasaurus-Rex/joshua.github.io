import Dexie, { type EntityTable } from 'dexie';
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
  }
}
export const db = new SchulDB();

// Persistenten Speicher anfordern, damit der Browser IndexedDB nicht räumt.
export const requestPersistence = () => navigator.storage?.persist?.();
