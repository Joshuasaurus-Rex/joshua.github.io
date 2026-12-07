import { strToU8, zip, type Zippable } from 'fflate';
import { db } from '../../db/db';
import type { Doc, Mark, Page } from '../../db/schema';
import { renderPageCanvas } from '../ai/render';

export interface MarkRow { key: string; doc: Doc; page: Page; mark: Mark; subject: string }

/** Alle Markierungen (optional gefiltert), neueste zuerst. */
export async function loadMarks(): Promise<MarkRow[]> {
  const [docs, pages, subs] = await Promise.all([db.docs.toArray(), db.pages.toArray(), db.subjects.toArray()]);
  const dm = new Map(docs.map(d => [d.id!, d])), sm = new Map(subs.map(s => [s.id!, s.name]));
  const rows: MarkRow[] = [];
  for (const p of pages) for (const m of p.marks ?? []) { const doc = dm.get(p.docId); if (doc) rows.push({ key: `${p.id}:${m.id}`, doc, page: p, mark: m, subject: sm.get(doc.subjectId ?? -1) ?? '' }); }
  return rows.sort((a, b) => b.mark.at - a.mark.at);
}

const pageCache = new Map<string, Promise<HTMLCanvasElement>>();
/** Ausschnitt einer Markierung als PNG (data-URL). Seitenbilder werden zwischengespeichert. */
export async function markImage(r: MarkRow, width = 1400): Promise<string> {
  const k = `${r.page.id}:${r.doc.updatedAt}:${width}`;
  if (!pageCache.has(k)) { if (pageCache.size > 12) pageCache.delete(pageCache.keys().next().value!); pageCache.set(k, renderPageCanvas(r.doc, r.page, { strokes: r.page.strokes, shapes: r.page.shapes, textBoxes: r.page.textBoxes, images: r.page.images ?? [] }, width)); }
  const cv = await pageCache.get(k)!, pw = r.page.w ?? 1240, f = cv.width / pw, pad = 6;
  const x = Math.max(0, (r.mark.x - pad) * f), y = Math.max(0, (r.mark.y - pad) * f), w = Math.min(cv.width - x, (r.mark.w + 2 * pad) * f), h = Math.min(cv.height - y, (r.mark.h + 2 * pad) * f);
  const o = document.createElement('canvas'); o.width = Math.max(1, Math.round(w)); o.height = Math.max(1, Math.round(h));
  o.getContext('2d')!.drawImage(cv, x, y, w, h, 0, 0, o.width, o.height); return o.toDataURL('image/png');
}

const csvCell = (s: string) => `"${s.replace(/"/g, '""')}"`;
const fileBase = (r: MarkRow, i: number) => `${String(i + 1).padStart(3, '0')}_${(r.mark.label || 'markierung').replace(/[^\wäöüÄÖÜß-]+/g, '_').slice(0, 40)}`;
const meta = (r: MarkRow) => ({ titel: r.mark.label, notiz: r.mark.note ?? '', fach: r.subject, blatt: r.doc.title, seite: r.page.index + 1, datum: new Date(r.mark.at).toISOString().slice(0, 10) });

/** Reiner Text zum Einfügen in eine Lern-App. */
export const toText = (rows: MarkRow[]) => rows.map(r => { const m = meta(r); return [`${m.titel || '(ohne Titel)'}`, m.notiz && `→ ${m.notiz}`, `(${[m.fach, m.blatt, 'S. ' + m.seite].filter(Boolean).join(' · ')})`].filter(Boolean).join('\n'); }).join('\n\n');

/** CSV (Semikolon, UTF-8 mit BOM → öffnet sich in Excel richtig; für Anki/Quizlet: Spalten Titel;Notiz). */
export const toCsv = (rows: MarkRow[]) => '﻿' + ['Titel;Notiz;Fach;Blatt;Seite;Datum;Bild', ...rows.map((r, i) => { const m = meta(r); return [m.titel, m.notiz, m.fach, m.blatt, String(m.seite), m.datum, `bilder/${fileBase(r, i)}.png`].map(csvCell).join(';'); })].join('\r\n');

export async function toJson(rows: MarkRow[], withImages = true) {
  return JSON.stringify(await Promise.all(rows.map(async r => ({ id: r.mark.id, ...meta(r), ...(withImages ? { bild: await markImage(r) } : {}) }))), null, 1);
}

export async function toZip(rows: MarkRow[]): Promise<Blob> {
  const files: Zippable = { 'markierungen.csv': strToU8(toCsv(rows)), 'markierungen.txt': strToU8(toText(rows)) };
  for (let i = 0; i < rows.length; i++) files[`bilder/${fileBase(rows[i], i)}.png`] = Uint8Array.from(atob((await markImage(rows[i])).split(',')[1]), c => c.charCodeAt(0));
  const out = await new Promise<Uint8Array>((res, rej) => zip(files, { level: 0 }, (e, d) => (e ? rej(e) : res(d))));
  return new Blob([out as BlobPart], { type: 'application/zip' });
}
