import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import type { LearnStatus, Page, PageContent, Paper } from '../../db/schema';
import { InkCanvas, LH, LW, type Tool } from '../../components/InkCanvas';
import { PaperBackground } from '../../components/PaperBackground';
import { Toolbar } from './Toolbar';
import { Menu } from '../../components/Menu';
import { BinderSpine, PageHoles } from '../../components/PageDecor';
import { useSettings } from '../../lib/settings';
import { PdfPage } from '../pdf/PdfPage';
import { download, exportDoc } from '../pdf/export';

const content = (p: Page): PageContent => ({ strokes: p.strokes, shapes: p.shapes, textBoxes: p.textBoxes });
const STATUS: LearnStatus[] = ['neu', 'lernen', 'wiederholen', 'sicher'];
const field = 'touch-target bg-[var(--surface)] rounded-xl px-2 outline-none';

export function Editor({ docId, onClose }: { docId: number; onClose: () => void }) {
  const doc = useLiveQuery(() => db.docs.get(docId), [docId]);
  const pages = useLiveQuery(() => db.pages.where('docId').equals(docId).sortBy('index'), [docId]) ?? [];
  const subjects = useLiveQuery(() => db.subjects.toArray(), []) ?? [];
  const teachers = useLiveQuery(() => db.teachers.toArray(), []) ?? [];

  const hefter = useSettings(s => s.hefter);
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState('#111111');
  const [size, setSize] = useState(5);
  const [penOnly, setPenOnly] = useState(true);
  const [zoom, setZoom] = useState<number | null>(null);
  const [fit, setFit] = useState(0.6);
  const [focusBox, setFocusBox] = useState<string | null>(null);
  const [, bump] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const past = useRef<{ pageId: number; before: PageContent }[]>([]);
  const future = useRef<{ pageId: number; before: PageContent }[]>([]);
  // Optimistischer Zustand: Änderungen gelten sofort, die DB zieht asynchron nach (verhindert Überschreiben bei schnellen Strichen)
  const ovRef = useRef<Record<number, PageContent>>({});
  const [, setOv] = useState(0);
  const cur = (p: Page): PageContent => ovRef.current[p.id!] ?? content(p);
  const z = zoom ?? fit;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  useEffect(() => { past.current = []; future.current = []; setZoom(null); }, [docId]);

  // Seitenbreite anpassen
  useEffect(() => {
    const el = scroller.current; if (!el) return;
    const ro = new ResizeObserver(() => setFit(Math.max(0.25, Math.min(1.2, (el.clientWidth - 32) / LW))));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  // Strg+Mausrad / Pinch = Zoom (Desktop)
  useEffect(() => {
    const el = scroller.current; if (!el) return;
    const h = (e: WheelEvent) => { if (!e.ctrlKey) return; e.preventDefault(); setZoom(v => Math.max(0.25, Math.min(3, (v ?? fit) * (e.deltaY < 0 ? 1.08 : 0.92)))); };
    el.addEventListener('wheel', h, { passive: false }); return () => el.removeEventListener('wheel', h);
  }, [fit]);

  const save = async (pageId: number, next: PageContent) => {
    await db.pages.update(pageId, next);
    const all = await db.pages.where('docId').equals(docId).toArray();
    const text = all.flatMap(p => p.textBoxes.map(t => t.text)).join('\n');
    await db.docs.update(docId, { updatedAt: Date.now(), text: doc?.kind === 'pdf' ? doc.text : text });
  };
  const write = (pageId: number, next: PageContent) => { ovRef.current = { ...ovRef.current, [pageId]: next }; setOv(n => n + 1); save(pageId, next); bump(n => n + 1); };
  const change = (page: Page, fn: (c: PageContent) => PageContent) => {
    const base = cur(page), next = fn(base); if (next === base) return;
    past.current.push({ pageId: page.id!, before: base }); if (past.current.length > 200) past.current.shift();
    future.current = []; write(page.id!, next);
  };
  const undo = () => {
    const e = past.current.pop(); if (!e) return;
    const p = pages.find(p => p.id === e.pageId); if (p) future.current.push({ pageId: e.pageId, before: cur(p) });
    write(e.pageId, e.before);
  };
  const redo = () => {
    const e = future.current.pop(); if (!e) return;
    const p = pages.find(p => p.id === e.pageId); if (p) past.current.push({ pageId: e.pageId, before: cur(p) });
    write(e.pageId, e.before);
  };

  // Tastenkürzel (Desktop)
  useEffect(() => {
    const keys: Record<string, Tool> = { p: 'pen', h: 'highlighter', e: 'eraser', l: 'line', a: 'arrow', r: 'rect', o: 'ellipse', t: 'text' };
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea,select')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
      else if (!e.ctrlKey && !e.metaKey && keys[e.key.toLowerCase()]) setTool(keys[e.key.toLowerCase()]);
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  });

  const addPage = async () => {
    await db.pages.add({ docId, index: pages.length, strokes: [], shapes: [], textBoxes: [] });
    await db.docs.update(docId, { pageCount: pages.length + 1, updatedAt: Date.now() });
  };
  const delPage = async (p: Page) => {
    if (pages.length < 2 || !confirm('Seite löschen?')) return;
    await db.pages.delete(p.id!);
    await Promise.all(pages.filter(x => x.index > p.index).map(x => db.pages.update(x.id!, { index: x.index - 1 })));
    await db.docs.update(docId, { pageCount: pages.length - 1 });
  };
  const delDoc = async () => {
    if (!confirm('Diese Notiz endgültig löschen?')) return;
    await db.pages.where('docId').equals(docId).delete(); await db.docs.delete(docId); onClose();
  };
  const [exporting, setExporting] = useState(false);
  const doExport = async () => {
    if (!doc) return; setExporting(true);
    try { download(await exportDoc(doc, pages.map(p => ({ ...p, ...cur(p) }))), `${doc.title.replace(/[\\/:*?"<>|]/g, '_')}.pdf`); }
    catch (e) { alert('Export fehlgeschlagen: ' + (e as Error).message); } finally { setExporting(false); }
  };
  const patch = (d: Partial<NonNullable<typeof doc>>) => db.docs.update(docId, { ...d, updatedAt: Date.now() });

  const addText = (p: Page, x: number, y: number) => {
    const id = crypto.randomUUID(); setFocusBox(id);
    change(p, c => ({ ...c, textBoxes: [...c.textBoxes, { id, x, y, w: 420, text: '', size: 34, color }] }));
  };
  const editText = (p: Page, id: string, text: string) => {
    change(p, c => {
      const old = c.textBoxes.find(t => t.id === id); if (!old || (old.text === text && text.trim())) return c;
      return { ...c, textBoxes: text.trim() ? c.textBoxes.map(t => t.id === id ? { ...t, text } : t) : c.textBoxes.filter(t => t.id !== id) };
    });
  };

  const tagsText = useMemo(() => doc?.tags.join(', ') ?? '', [doc?.tags]);
  if (!doc) return null;
  const isPdf = doc.kind === 'pdf';
  const subjColor = subjects.find(x => x.id === doc.subjectId)?.color ?? '#64748b';

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0">
      <div className="h-1.5" style={{ background: subjColor }} />
      <div className="flex items-center gap-1 px-2 py-1.5">
        <input key={doc.id + 't'} className="touch-target flex-1 min-w-0 px-3 rounded-xl bg-transparent hover:bg-[var(--surface)] focus:bg-[var(--surface)] outline-none text-lg font-medium" defaultValue={doc.title} onBlur={e => patch({ title: e.target.value || 'Ohne Titel' })} />
        <Menu align="right" width="w-80" title="Details: Fach, Lehrer, Datum, Tags…" className="text-sm"
          button={<span className="flex items-center gap-2"><i className="w-3 h-3 rounded-full" style={{ background: subjColor }} />{subjects.find(x => x.id === doc.subjectId)?.name ?? 'Kein Fach'}<span className="text-[var(--muted)]">▾</span></span>}>
          <div className="flex flex-col gap-3 p-2 text-sm">
            <label className="flex flex-col gap-1"><span className="text-[var(--muted)]">Fach</span><select className={field} value={doc.subjectId ?? ''} onChange={e => patch({ subjectId: e.target.value ? +e.target.value : undefined })}>
              <option value="">–</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label className="flex flex-col gap-1"><span className="text-[var(--muted)]">Lehrer</span><select className={field} value={doc.teacherId ?? ''} onChange={e => patch({ teacherId: e.target.value ? +e.target.value : undefined })}>
              <option value="">–</option>{teachers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1"><span className="text-[var(--muted)]">Lernstatus</span><select className={field} value={doc.status} onChange={e => patch({ status: e.target.value as LearnStatus })}>{STATUS.map(s => <option key={s}>{s}</option>)}</select></label>
              <label className="flex flex-col gap-1"><span className="text-[var(--muted)]">Datum</span><input type="date" className={field} value={doc.date} onChange={e => patch({ date: e.target.value })} /></label>
            </div>
            <label className="flex flex-col gap-1"><span className="text-[var(--muted)]">Tags (Komma getrennt)</span><input key={doc.id + 'g'} className={field} placeholder="Klausur, Wichtig" defaultValue={tagsText} onBlur={e => patch({ tags: e.target.value.split(',').map(t => t.trim()).filter(Boolean) })} /></label>
            {!isPdf && <label className="flex flex-col gap-1"><span className="text-[var(--muted)]">Papier</span><select className={field} value={doc.paper} onChange={e => patch({ paper: e.target.value as Paper })}>
              <option value="blank">Blanko</option><option value="lined">Liniert</option><option value="grid">Kariert</option><option value="cornell">Cornell</option></select></label>}
            <button className="touch-target rounded-xl text-red-500 hover:bg-[var(--surface)]" onClick={delDoc}>🗑 Löschen</button>
          </div>
        </Menu>
        <button className="touch-target px-4 rounded-xl bg-[var(--surface)] hover:brightness-125 disabled:opacity-50 shrink-0" disabled={exporting} onClick={doExport} title="Als PDF mit Notizen exportieren">{exporting ? '…' : '⬇ PDF'}</button>
      </div>
      <Toolbar {...{ tool, setTool, color, setColor, size, setSize, penOnly, setPenOnly, undo, redo, zoom: z, setZoom }}
        canUndo={past.current.length > 0} canRedo={future.current.length > 0} />
      <div ref={scroller} className={`flex-1 overflow-auto bg-[var(--surface)] p-4 ${hefter ? "pl-16" : ""}`}>
        {pages.map(p => { const pw = p.w ?? LW, ph = p.h ?? LH; return (
          <div key={p.id} className="relative mx-auto mb-6 group" style={{ width: pw * z, height: ph * z }}>
            <div className="absolute inset-0 origin-top-left shadow-xl" style={{ width: pw, height: ph, transform: `scale(${z})`, background: isPdf ? '#fff' : '#fffdf7' }}>
              {isPdf && doc.pdfBlobId ? <PdfPage blobId={doc.pdfBlobId} pageNumber={p.index + 1} w={pw} h={ph} scale={z * dpr} /> : <PaperBackground type={doc.paper} />}
              {hefter && <><PageHoles /><BinderSpine color={subjColor} /></>}
              <InkCanvas content={cur(p)} w={pw} h={ph} tool={tool} color={color} size={size} penOnly={penOnly} scale={z * dpr}
                onChange={fn => change(p, fn)} onTextAt={(x, y) => addText(p, x, y)} />
              {cur(p).textBoxes.map(t => (
                <textarea key={t.id} defaultValue={t.text} rows={1} placeholder="Text…"
                  ref={el => { if (!el) return; el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; if (focusBox === t.id) setTimeout(() => { el.focus(); setFocusBox(null); }, 30); }}
                  className="absolute bg-transparent outline-none resize-none overflow-hidden border border-dashed border-transparent focus:border-blue-400"
                  style={{ left: t.x, top: t.y, width: t.w, fontSize: t.size, lineHeight: 1.4, color: t.color, pointerEvents: tool === 'text' ? 'auto' : 'none' }}
                  onInput={e => { const el = e.currentTarget; el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }}
                  onBlur={e => editText(p, t.id, e.target.value)} />
              ))}
            </div>
            <div className="absolute -right-1 top-0 translate-x-full pl-2 text-xs text-[var(--muted)] hidden xl:flex flex-col gap-1">
              <span>{p.index + 1}/{pages.length}</span>
              {!isPdf && pages.length > 1 && <button onClick={() => delPage(p)} title="Seite löschen">🗑</button>}
            </div>
          </div>
        ); })}
        {!isPdf && <button onClick={addPage} className="touch-target mx-auto block px-6 rounded-xl bg-[var(--accent)] text-black font-medium">+ Seite</button>}
      </div>
    </div>
  );
}
