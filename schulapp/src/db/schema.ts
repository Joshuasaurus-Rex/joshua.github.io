export type LearnStatus = 'neu' | 'lernen' | 'wiederholen' | 'sicher';
export type Paper = 'blank' | 'lined' | 'grid' | 'cornell';
export type DocKind = 'note' | 'pdf';

/** Felder für den Geräte-Abgleich: uid = geräteübergreifende ID, mod = letzte Änderung (ms). */
export interface Syncable { uid?: string; mod?: number }

export interface Folder extends Syncable { id?: number; name: string; parentId: number | null; color?: string }
export interface Subject extends Syncable { id?: number; name: string; color: string }
export interface Teacher extends Syncable { id?: number; name: string }

/** Eine Notiz oder ein PDF – gemeinsame Metadaten für Filter & Suche. */
export type DocRole = 'arbeitsblatt' | 'loesung' | 'ausgefuellt';   // Aufgaben | meine Lösungen (extra Blatt) | direkt beschriebenes Arbeitsblatt
export interface Doc extends Syncable {
  id?: number;
  role?: DocRole;      // Arbeitsblatt (Aufgaben) oder Lösungsblatt (meine Lösungen)
  pairId?: number;     // Lösungsblatt → zugehöriges Arbeitsblatt
  kind: DocKind;
  title: string;
  folderId: number | null;
  subjectId?: number;
  teacherId?: number;
  tags: string[];
  status: LearnStatus;
  date: string;               // ISO yyyy-mm-dd
  paper: Paper;
  text: string;               // Textfelder + extrahierter PDF-Text (Volltextsuche)
  pdfBlobId?: number;         // -> blobs
  pageCount: number;
  createdAt: number;
  updatedAt: number;
}

/** Eine Seite: Striche + Textfelder als Vektordaten (verlustfrei, exportierbar). */
export interface Page extends Syncable {
  id?: number;
  docId: number;
  index: number;
  strokes: Stroke[];
  textBoxes: TextBox[];
  shapes: Shape[];
  /** Logische Seitengröße (nur PDF; Notizen = 1240×1754). */
  w?: number; h?: number;
  images?: ImageItem[];
  /** PDF: Nummer der Originalseite (1-basiert). 0 = eingefügte Leerseite. Fehlt bei älteren Daten → index+1. */
  srcPage?: number;
  /** Papier dieser Seite (Notizen und eingefügte Leerseiten); fehlt → Papier des Blatts. */
  paper?: Paper;
  /** Markierungen (zum späteren Abfragen/Exportieren). */
  marks?: Mark[];
}
/** Markierter Bereich auf einer Seite (Seiten-Koordinaten) mit Beschriftung. */
export interface Mark { id: string; x: number; y: number; w: number; h: number; label: string; note?: string; at: number }
export interface ImageItem { id: string; blobId: number; x: number; y: number; w: number; h: number }
export interface Stroke {
  id: string; tool: 'pen' | 'highlighter'; color: string; size: number;
  points: [x: number, y: number, pressure: number][];
}
export type TextFont = 'sans' | 'serif' | 'mono' | 'hand';
export interface TextBox {
  id: string; x: number; y: number; w: number; text: string; size: number; color: string;
  h?: number;            // Mindesthöhe (Box lässt sich größer ziehen)
  font?: TextFont; lh?: number;   // Schriftart, Zeilenabstand (Faktor, Standard 1,4)
  bold?: boolean; italic?: boolean;
}
export interface Shape { id: string; type: 'line' | 'rect' | 'ellipse' | 'arrow'; x1: number; y1: number; x2: number; y2: number; color: string; size: number }

/** Bidirektionale Links: [[Notiz]], PDF-Seite oder URL. Backlinks = Abfrage über toDocId. */
export interface Link extends Syncable {
  id?: number;
  fromDocId: number; fromPage: number;
  rect: [x: number, y: number, w: number, h: number];
  toDocId?: number; toPage?: number; url?: string;
}

/** Große Binärdaten (PDF, .docx-Vorlagen) getrennt, damit Listen schnell bleiben. */
export interface BlobRec extends Syncable { id?: number; name: string; mime: string; data: Blob; createdAt: number }

export interface ReportTemplate extends Syncable { id?: number; name: string; blobId: number }
export interface Report extends Syncable {
  id?: number; templateId: number; week: number; year: number; dateFrom: string; dateTo: string;
  tasks: string; school: string; hours: number; hoursSchool?: number; createdAt: number;
  days?: { text: string; hours: string }[]; bemerkungen?: string; abteilung?: string;
}

/** Inhalt einer Seite (Undo/Redo arbeitet auf diesen Snapshots). */
export type PageContent = Pick<Page, 'strokes' | 'shapes' | 'textBoxes' | 'images' | 'marks'>;
