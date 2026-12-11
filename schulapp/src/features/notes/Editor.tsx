import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import type { DocRole, LearnStatus, Page, PageContent, Paper } from '../../db/schema';
import { InkCanvas, LH, LW, type Tool } from '../../components/InkCanvas';
import { PaperBackground } from '../../components/PaperBackground';
import { Toolbar } from './Toolbar';
import { Menu } from '../../components/Menu';
import { BinderSpine, PageHoles } from '../../components/PageDecor';
import { useSettings } from '../../lib/settings';
import { PdfPage } from '../pdf/PdfPage';
import { download, exportDoc } from '../pdf/export';
import { MarkDialog } from './MarkDialog';
import { TextBar } from './TextBar';
import { fontFamily, loadTextDef, saveTextDef } from '../../lib/text';
import { ImageLayer, SelectLayer, startDrag, type Live } from './PageOverlays';
import { LinkDialog } from './LinkDialog';
import { LinksMenu } from './LinksMenu';
import { storeImage } from '../../lib/images';
import { flatTree } from '../../lib/folders';
import { appendPdf, deleteDocs } from '../../lib/docs';
import { AiDialog } from '../ai/AiDialog';
import { buildPlan, buildPrompt, loadPrefs, sendToGeminiApp, syncFirst } from '../ai/share';
import { getAi } from '../ai/gemini';

const content = (p: Page): PageContent => ({ strokes: p.strokes, shapes: p.shapes, textBoxes: p.textBoxes, images: p.images ?? [], marks: p.marks ?? [] });
const STATUS: LearnStatus[] = ['neu', 'lernen', 'wiederholen', 'sicher'];
const PAPERS: [Paper, string][] = [['blank', 'Blanko'], ['lined', 'Liniert'], ['grid', 'Kariert'], ['cornell', 'Cornell']];
const field = 'touch-target bg-[var(--surface)] rounded-xl px-2 outline-none';

export function Editor({ docId, onClose, onOpenDoc, targetPage, focus, onFocus }: { docId: number; onClose: () => void; onOpenDoc: (id: number, page?: number) => void; targetPage?: number | null; focus?: boolean; onFocus?: () => void }) {
  const doc = useLiveQuery(() => db.docs.get(docId), [docId]);
  const pages = useLiveQuery(() => db.pages.where('docId').equals(docId).sortBy('index'), [docId]) ?? [];
  const subjects = useLiveQuery(() => db.subjects.toArray(), []) ?? [];
  const teachers = useLiveQuery(() => db.teachers.toArray(), []) ?? [];
  const folders = useLiveQuery(() => db.folders.toArray(), []) ?? [];
  const allDocs = useLiveQuery(() => db.docs.toArray(), []) ?? [];

  const hefter = useSettings(s => s.hefter);
  const [tool, setTool] = useState<Tool>('pen');
  const [penColor, setPenColor] = useState('#111111');
  const [mColor, setMColorRaw] = useState(() => localStorage.getItem('marker.color') || '#facc15');
  const [mSize, setMSizeRaw] = useState(() => Number(localStorage.getItem('marker.size')) || 28);
  const setMColor = (c: string) => { localStorage.setItem('marker.color', c); setMColorRaw(c); };
  const setMSize = (n: number) => { localStorage.setItem('marker.size', String(n)); setMSizeRaw(n); };
  const hl = tool === 'highlighter';
  const color = hl ? mColor : penColor, setColor = hl ? setMColor : setPenColor;
  const [penSizeRaw, setSizeRaw] = useState(() => Number(localStorage.getItem('ink.size')) || 5);
  const setPenSize = (n: number) => { localStorage.setItem('ink.size', String(n)); setSizeRaw(n); };
  const size = hl ? mSize : penSizeRaw, setSize = hl ? setMSize : setPenSize;
  const [penOnly, setPenOnly] = useState(true);
  // Hand: 0 = gesperrt, 1 = ein Finger scrollt, 2 = erst zwei Finger scrollen/zoomen (Standard, Handballen bleibt wirkungslos)
  const [fingers, setFingersRaw] = useState<0 | 1 | 2>(() => (Number(localStorage.getItem('fingersMode') ?? 1) as 0 | 1 | 2));
  const setFingers = (n: 0 | 1 | 2) => { localStorage.setItem('fingersMode', String(n)); setFingersRaw(n); };
  const [locked, setLockedRaw] = useState(() => localStorage.getItem('sheetLock') === '1');
  const setLocked = (b: boolean) => { localStorage.setItem('sheetLock', b ? '1' : '0'); setLockedRaw(b); };
  const lockedRef = useRef(locked); lockedRef.current = locked;
  const fingersRef = useRef(fingers); fingersRef.current = fingers;
  const [zoom, setZoom] = useState<number | null>(null);
  const [fit, setFit] = useState(0.6);
  const [focusBox, setFocusBox] = useState<string | null>(null);
  const [activeBox, setActiveBox] = useState<{ pageId: number; id: string } | null>(null);
  const prevActive = useRef<{ pageId: number; id: string } | null>(null);
  const [live, setLive] = useState<Live>(null);
  const [markEdit, setMarkEdit] = useState<{ page: Page; mark: import('../../db/schema').Mark; isNew: boolean } | null>(null);
  const [linkDraft, setLinkDraft] = useState<{ index: number; rect: [number, number, number, number] } | null>(null);
  const activePage = useRef(0);
  const links = useLiveQuery(() => db.links.where('fromDocId').equals(docId).toArray(), [docId]) ?? [];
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
  // Nach Cloud-Abgleich: lokale Zwischenstände verwerfen, damit geänderte Seiten von anderen Geräten sichtbar werden
  useEffect(() => { const h = () => { ovRef.current = {}; setOv(n => n + 1); }; window.addEventListener('schulapp-synced', h); return () => window.removeEventListener('schulapp-synced', h); }, []);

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

  // Stift schreibt, Finger bewegt das Blatt (1 Finger = scrollen, 2 Finger = zoomen). Handballen wird ignoriert.
  const zRef = useRef(z); zRef.current = z;
  const anchor = useRef<{ cx: number; cy: number; px: number; py: number } | null>(null);
  useLayoutEffect(() => { const a = anchor.current, el = scroller.current; if (!a || !el) return; el.scrollLeft = a.px * z - a.cx; el.scrollTop = a.py * z - a.cy; anchor.current = null; }, [z]);
  useEffect(() => {
    const el = scroller.current; if (!el || !penOnly) return;
    const pts = new Map<number, { x: number; y: number }>(); let penDown = false, lastPen = 0;
    let d0 = 0, pinching = false;
    let raf = 0, sx = 0, sy = 0, lock: 'x' | 'y' | null = null, moved = false, vx = 0, vy = 0;
    let hist: { t: number; x: number; y: number }[] = [];
    const rej = () => penDown || Date.now() - lastPen < 1200;   // Stift über dem Display (Hover) oder gerade benutzt → Hand ignorieren
    const palm = (e: PointerEvent) => Math.max(e.width || 0, e.height || 0) > 60;   // große Auflagefläche = Handballen
    const bad = new Set<number>();                                                   // als Hand erkannte Berührungen: bis zum Loslassen gesperrt
    const stop = () => cancelAnimationFrame(raf);
    const info = () => { const a = [...pts.values()]; return { cx: (a[0].x + a[1].x) / 2, cy: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1 }; };
    const fling = () => { vx *= 0.92; vy *= 0.92; el.scrollLeft -= vx; el.scrollTop -= vy; if (Math.abs(vx) + Math.abs(vy) > 0.5) raf = requestAnimationFrame(fling); };
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'pen') { penDown = true; lastPen = Date.now(); for (const id of pts.keys()) bad.add(id); pts.clear(); stop(); return; }
      if (e.pointerType !== 'touch') return;
      if (fingersRef.current === 0 || lockedRef.current) return;
      if (rej() || palm(e) || pts.size >= 2) { bad.add(e.pointerId); for (const id of pts.keys()) if (palm(e)) bad.add(id); if (palm(e)) pts.clear(); return; }
      stop();
      if ((e.target as HTMLElement).closest('input,textarea,select,button,a,label,[data-nopan]')) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); sx = e.clientX; sy = e.clientY; lock = null; moved = false; vx = vy = 0; hist = [];
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'pen') { lastPen = Date.now(); return; }
      const o = pts.get(e.pointerId); if (!o || bad.has(e.pointerId)) return;
      if (rej() || palm(e)) { bad.add(e.pointerId); pts.clear(); return; }
      if (pts.size === 1) {
        if (fingersRef.current === 2) return;   // ein Finger / Handballen tut nichts
        // Schwelle + Achsensperre: verhindert Wackeln durch kleine Fingerbewegungen
        if (!moved) { const ax = Math.abs(e.clientX - sx), ay = Math.abs(e.clientY - sy); if (Math.max(ax, ay) < 14) return; moved = true; lock = ax > ay * 1.6 ? 'x' : ay > ax * 1.6 ? 'y' : null; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); hist = [{ t: performance.now(), x: e.clientX, y: e.clientY }]; return; }
        const dx = lock === 'y' ? 0 : e.clientX - o.x, dy = lock === 'x' ? 0 : e.clientY - o.y, now = performance.now();
        el.scrollLeft -= dx; el.scrollTop -= dy; hist.push({ t: now, x: e.clientX, y: e.clientY }); while (hist.length > 2 && now - hist[0].t > 100) hist.shift();
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); return;
      }
      const before = info(); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); const after = info();
      if (!pinching) { if (!d0) d0 = before.d; if (Math.abs(after.d / d0 - 1) > 0.1) pinching = true; }   // Totzone: erst echtes Spreizen zoomt
      const r = el.getBoundingClientRect(), ratio = !pinching || Math.abs(after.d / before.d - 1) < 0.01 ? 1 : after.d / before.d, nz = Math.max(0.25, Math.min(3, zRef.current * ratio));
      el.scrollLeft -= after.cx - before.cx; el.scrollTop -= after.cy - before.cy;
      if (nz === zRef.current) return;
      anchor.current = { cx: after.cx - r.left, cy: after.cy - r.top, px: (el.scrollLeft + after.cx - r.left) / zRef.current, py: (el.scrollTop + after.cy - r.top) / zRef.current };
      zRef.current = nz; setZoom(nz);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerType === 'pen') { penDown = false; lastPen = Date.now(); }
      bad.delete(e.pointerId); if (pts.size <= 2) { d0 = 0; pinching = false; }
      const had = pts.size === 1 && pts.has(e.pointerId); pts.delete(e.pointerId);
      if (had && moved && hist.length > 1 && performance.now() - hist[hist.length - 1].t < 60) {
        const a = hist[0], b = hist[hist.length - 1], dt = Math.max(16, b.t - a.t), cap = (v: number) => Math.max(-22, Math.min(22, v));   // px pro Frame, begrenzt: kein „50 Seiten weiter“
        vx = lock === 'y' ? 0 : cap(((b.x - a.x) / dt) * 16); vy = lock === 'x' ? 0 : cap(((b.y - a.y) / dt) * 16);
        if (Math.abs(vx) + Math.abs(vy) > 4) raf = requestAnimationFrame(fling);
      }
    };
    el.addEventListener('pointerdown', down, true); el.addEventListener('pointermove', move, true);
    el.addEventListener('pointerup', up, true); el.addEventListener('pointercancel', up, true);
    return () => { stop(); el.removeEventListener('pointerdown', down, true); el.removeEventListener('pointermove', move, true); el.removeEventListener('pointerup', up, true); el.removeEventListener('pointercancel', up, true); };
  }, [penOnly, !!doc]);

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
    const keys: Record<string, Tool> = { v: 'select', k: 'link', m: 'mark', p: 'pen', h: 'highlighter', e: 'eraser', l: 'line', a: 'arrow', r: 'rect', o: 'ellipse', t: 'text' };
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea,select')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
      else if (!e.ctrlKey && !e.metaKey && keys[e.key.toLowerCase()]) setTool(keys[e.key.toLowerCase()]);
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  });

  // ---- Seiten verwalten ----
  const isPdfDoc = doc?.kind === 'pdf';
  const [newPaper, setNewPaperRaw] = useState<Paper>(() => (localStorage.getItem('newPaper') as Paper) || 'lined');
  const setNewPaper = (x: Paper) => { localStorage.setItem('newPaper', x); setNewPaperRaw(x); };
  const [appending, setAppending] = useState(false);
  const doAppend = async (f: File | undefined) => {
    if (!f) return; setAppending(true);
    try { const n = await appendPdf(docId, f); setToast(`${n} Seite${n === 1 ? '' : 'n'} angehängt.`); }
    catch (e) { alert('PDF konnte nicht angehängt werden: ' + (e as Error).message); } finally { setAppending(false); }
  };
  /** Neue Reihenfolge speichern. Bei PDFs wird die Originalseite (srcPage) festgeschrieben, bevor sich index ändert. */
  const reindex = async (order: Page[]) => {
    await db.transaction('rw', db.pages, db.docs, async () => {
      for (let i = 0; i < order.length; i++) {
        const p = order[i], patch: Partial<Page> = {};
        if (p.index !== i) patch.index = i;
        if (isPdfDoc && p.srcPage === undefined && p.id) patch.srcPage = p.index + 1;
        if (Object.keys(patch).length) await db.pages.update(p.id!, patch);
      }
      await db.docs.update(docId, { pageCount: order.length, updatedAt: Date.now() });
    });
  };
  const blankPage = (ref?: Page): Omit<Page, 'id' | 'index'> => ({ docId, strokes: [], shapes: [], textBoxes: [], images: [], paper: newPaper, ...(isPdfDoc ? { w: ref?.w ?? 1240, h: ref?.h ?? 1754, srcPage: 0 } : {}) });
  const insertPage = async (at: number) => {
    const ref = pages[Math.min(at, pages.length - 1)];
    const order = [...pages]; const np = { ...blankPage(ref), index: at } as Page;
    const id = (await db.pages.add(np)) as number; order.splice(at, 0, { ...np, id });
    await reindex(order);
  };
  const addPage = () => insertPage(pages.length);
  const movePage = async (p: Page, dir: -1 | 1) => {
    const order = [...pages], j = p.index + dir; if (j < 0 || j >= order.length) return;
    [order[p.index], order[j]] = [order[j], order[p.index]]; await reindex(order);
  };
  const delPage = async (p: Page) => {
    if (pages.length < 2 || !confirm('Seite löschen?' + (isPdfDoc ? ' (Das Original-PDF bleibt unverändert, die Seite entfällt nur hier und im Export.)' : ''))) return;
    await db.pages.delete(p.id!); await db.links.where('fromDocId').equals(docId).filter(l => l.fromPage === p.index).delete();
    await reindex(pages.filter(x => x.id !== p.id));
  };
  const addImage = async (file: File) => {
    const p = pages.find(x => x.index === activePage.current) ?? pages[0]; if (!p) return;
    try {
      const im = await storeImage(file), pw = p.w ?? LW, w = Math.min(im.w, pw * 0.5), h = (im.h / im.w) * w;
      change(p, c => ({ ...c, images: [...(c.images ?? []), { id: crypto.randomUUID(), blobId: im.blobId, x: (pw - w) / 2, y: 160, w, h }] }));
      setTool('select');
    } catch (e) { alert('Bild konnte nicht eingefügt werden: ' + (e as Error).message); }
  };
  const openLink = (l: { url?: string; toDocId?: number; toPage?: number }) => l.url ? window.open(l.url, '_blank', 'noopener') : l.toDocId && onOpenDoc(l.toDocId, l.toPage);

  // Zu Zielseite springen (aus Link/Backlink)
  useEffect(() => {
    if (!targetPage || !pages.length) return;
    const t = setTimeout(() => scroller.current?.querySelector(`#pg-${targetPage - 1}`)?.scrollIntoView({ block: 'start' }), 150);
    return () => clearTimeout(t);
  }, [targetPage, pages.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const newSolution = async () => {
    if (!doc) return; const now = Date.now();
    const id = (await db.docs.add({ kind: 'note', title: `${doc.title} – Lösung`, role: 'loesung', pairId: docId, folderId: doc.folderId, subjectId: doc.subjectId, teacherId: doc.teacherId, tags: doc.tags, status: 'neu',
      date: new Date().toISOString().slice(0, 10), paper: 'lined', text: '', pageCount: 1, createdAt: now, updatedAt: now })) as number;
    await db.pages.add({ docId: id, index: 0, strokes: [], textBoxes: [], shapes: [], images: [] });
    if (!doc.role) await db.docs.update(docId, { role: 'arbeitsblatt' });
    onOpenDoc(id);
  };
  const delDoc = async () => {
    if (!confirm('Diese Notiz endgültig löschen?')) return;
    await deleteDocs([docId]); onClose();
  };
  const [aiPage, setAiPage] = useState<Page | null>(null); const [aiAuto, setAiAuto] = useState(false);
  /** Seite, die im Scroll-Bereich am meisten sichtbar ist */
  const visiblePage = () => {
    const sc = scroller.current; if (!sc) return pages[0];
    const r = sc.getBoundingClientRect(); let best = pages[0], bestV = -1;
    for (const p of pages) { const el = sc.querySelector(`#pg-${p.index}`)?.getBoundingClientRect(); if (!el) continue; const v = Math.min(el.bottom, r.bottom) - Math.max(el.top, r.top); if (v > bestV) { bestV = v; best = p; } }
    return best;
  };
  const [toast, setToast] = useState(''); const [sharing, setSharing] = useState(false);
  /** Ein Tipp: sichtbare Seite (bei Lösungsblatt + zugehöriges Arbeitsblatt) mit zuletzt gewählten Einstellungen an die Gemini-App */
  const quickGemini = async () => {
    const p = visiblePage(); if (!p || !doc) return;
    // Lösungsblatt ohne zugeordnetes Arbeitsblatt: erst im Dialog die Aufgaben wählen lassen, statt ohne Aufgaben zu senden
    setSharing(true); await syncFirst(); const fresh = (await db.docs.get(docId)) ?? doc; setSharing(false);
    if (fresh.role === 'loesung' && !fresh.pairId) { setAiAuto(false); setAiPage(p); setToast('Zu diesem Lösungsblatt ist noch kein Arbeitsblatt zugeordnet: wähle im Dialog bei „Aufgaben stehen“ das Arbeitsblatt (oder ordne es dauerhaft im Details-Menü zu).'); setTimeout(() => setToast(''), 12000); return; }
    setSharing(true); setToast('');
    try {
      const pl = await buildPlan(doc, p, cur(p), { width: 2000, quality: 0.92 }), pr = loadPrefs();
      const msg = await sendToGeminiApp(pl, doc.title, buildPrompt({ ...pr, subject: subjects.find(x => x.id === doc.subjectId)?.name, title: doc.title, plan: pl, stitched: true, filled: doc.role === 'ausgefuellt' }));
      setToast(`${pl.nTask + pl.nOwn} Seite(n) gesendet (${pl.nTask ? pl.nTask + ' Aufgaben + ' : ''}${pl.nOwn} ${doc.role === 'loesung' ? 'Lösungen' : 'bearbeitet'}). ${!pl.nTask && doc.role !== 'ausgefuellt' ? '⚠ Es wurde KEIN Arbeitsblatt mitgeschickt (Aufgaben fehlen) – im Details-Menü Blatt-Typ + Zuordnung setzen oder im 🤖-Dialog das Arbeitsblatt wählen. ' : ''}${msg}`);
    } catch (e) { if ((e as Error).name !== 'AbortError') setToast('❌ ' + (e as Error).message); } finally { setSharing(false); setTimeout(() => setToast(''), 12000); }
  };
  const [exporting, setExporting] = useState(false);
  const doExport = async () => {
    if (!doc) return; setExporting(true);
    try { download(await exportDoc(doc, pages.map(p => ({ ...p, ...cur(p) }))), `${doc.title.replace(/[\\/:*?"<>|]/g, '_')}.pdf`); }
    catch (e) { alert('Export fehlgeschlagen: ' + (e as Error).message); } finally { setExporting(false); }
  };
  const patch = (d: Partial<NonNullable<typeof doc>>) => db.docs.update(docId, { ...d, updatedAt: Date.now() });

  const addText = (p: Page, x: number, y: number) => {
    const id = crypto.randomUUID(), d = loadTextDef(penColor); setFocusBox(id); setActiveBox({ pageId: p.id!, id });
    change(p, c => ({ ...c, textBoxes: [...c.textBoxes, { id, x, y, w: 520, text: '', size: d.size, color: d.color, font: d.font, lh: d.lh, bold: d.bold, italic: d.italic }] }));
  };
  const editText = (p: Page, id: string, text: string) => {
    change(p, c => { const old = c.textBoxes.find(t => t.id === id); if (!old || old.text === text) return c; return { ...c, textBoxes: c.textBoxes.map(t => t.id === id ? { ...t, text } : t) }; });
  };
  const patchBox = (p: Page, id: string, patch: Partial<import('../../db/schema').TextBox>) => change(p, c => ({ ...c, textBoxes: c.textBoxes.map(t => t.id === id ? { ...t, ...patch } : t) }));
  const activePg = activeBox ? pages.find(x => x.id === activeBox.pageId) : undefined;
  const activeTb = activePg && activeBox ? cur(activePg).textBoxes.find(t => t.id === activeBox.id) : undefined;
  // Leere Textfelder verschwinden, sobald man ein anderes Feld/Werkzeug nutzt; Format-Leiste nur bei Text/Auswahl
  useEffect(() => {
    const prev = prevActive.current; prevActive.current = activeBox;
    if (prev && prev.id !== activeBox?.id) { const pg = pages.find(x => x.id === prev.pageId), t = pg && cur(pg).textBoxes.find(x => x.id === prev.id); if (pg && t && !t.text.trim()) change(pg, c => ({ ...c, textBoxes: c.textBoxes.filter(x => x.id !== prev.id) })); }
  }, [activeBox?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (tool !== 'text' && tool !== 'select') setActiveBox(null); }, [tool]);

  const tagsText = useMemo(() => doc?.tags.join(', ') ?? '', [doc?.tags]);
  if (!doc) return null;
  const isPdf = doc.kind === 'pdf';
  const subjColor = subjects.find(x => x.id === doc.subjectId)?.color ?? '#64748b';

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0">
      <div className="h-1.5" style={{ background: subjColor }} />
      <div className="flex items-center gap-1 px-2 py-1.5">
        {onFocus && <button className="touch-target w-11 grid place-items-center rounded-full hover:bg-[var(--surface)] shrink-0" onClick={onFocus} title={focus ? 'Seitenleiste und Kopfzeile wieder einblenden' : 'Nur das Blatt anzeigen (Vollbild)'}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{focus ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}</svg></button>}
        <input key={doc.id + 't'} className="touch-target flex-1 min-w-0 px-3 rounded-xl bg-transparent hover:bg-[var(--surface)] focus:bg-[var(--surface)] outline-none text-lg font-medium" defaultValue={doc.title} onBlur={e => patch({ title: e.target.value || 'Ohne Titel' })} />
        <Menu align="right" width="w-80" title="Details: Fach, Lehrer, Datum, Tags…" className="text-sm"
          button={<span className="flex items-center gap-2"><i className="w-3 h-3 rounded-full" style={{ background: subjColor }} />{subjects.find(x => x.id === doc.subjectId)?.name ?? 'Kein Fach'}<span className="text-[var(--muted)]">▾</span></span>}>
          <div className="flex flex-col gap-3 p-2 text-sm">
            <label className="flex flex-col gap-1"><span className="text-[var(--muted)]">Fach</span><select className={field} value={doc.subjectId ?? ''} onChange={e => patch({ subjectId: e.target.value ? +e.target.value : undefined })}>
              <option value="">–</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label className="flex flex-col gap-1"><span className="text-[var(--muted)]">Lehrer</span><select className={field} value={doc.teacherId ?? ''} onChange={e => patch({ teacherId: e.target.value ? +e.target.value : undefined })}>
              <option value="">–</option>{teachers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label className="flex flex-col gap-1"><span className="text-[var(--muted)]">Ordner</span><select className={field} value={doc.folderId ?? ''} onChange={e => patch({ folderId: e.target.value ? +e.target.value : null })}>
              <option value="">– (kein Ordner)</option>{flatTree(folders).map(({ folder, depth }) => <option key={folder.id} value={folder.id}>{'\u00A0\u00A0'.repeat(depth)}📁 {folder.name}</option>)}</select></label>
            <label className="flex flex-col gap-1"><span className="text-[var(--muted)]">Blatt-Typ</span><select className={field} value={doc.role ?? ''} onChange={e => patch({ role: (e.target.value || undefined) as DocRole | undefined, ...(e.target.value === 'loesung' ? {} : { pairId: undefined }) })}>
              <option value="">–</option><option value="arbeitsblatt">📝 Arbeitsblatt (Aufgaben)</option><option value="loesung">✅ Lösungsblatt (meine Lösungen, extra Blatt)</option><option value="ausgefuellt">✍ Direkt beschriebenes Arbeitsblatt</option></select></label>
            {doc.role === 'loesung' && <label className="flex flex-col gap-1"><span className="text-[var(--muted)]">Gehört zu Arbeitsblatt</span><select className={field} value={doc.pairId ?? ''} onChange={e => patch({ pairId: e.target.value ? +e.target.value : undefined })}>
              <option value="">–</option>{allDocs.filter(d => d.id !== docId && d.role !== 'loesung').map(d => <option key={d.id} value={d.id}>{d.title}</option>)}</select></label>}
            {doc.role !== 'loesung' && <button className="touch-target rounded-xl bg-[var(--surface)] hover:brightness-125" onClick={newSolution}>➕ Lösungsblatt dazu anlegen</button>}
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
        <LinksMenu doc={doc} onOpen={onOpenDoc} />
        <button className="touch-target px-4 rounded-full bg-[var(--accent)] text-black font-medium hover:brightness-110 shrink-0 disabled:opacity-50" disabled={sharing} onClick={quickGemini} title="Sichtbare Seite sofort an die Gemini-App senden (mit den zuletzt gewählten KI-Einstellungen)">{sharing ? '…' : 'Gemini'}</button>
        <button className="touch-target px-3 rounded-full border border-[var(--line)] hover:bg-[var(--surface)] shrink-0" onClick={() => { setAiAuto(!!getAi().key); setAiPage(visiblePage() ?? null); }} title="Direkt prüfen (einzelne Bilder, Ergebnis erscheint hier) – gute Lesbarkeit auch bei mehreren Seiten. Dort auch: Modus, Aufgabenart, Seiten wählen">Prüfen</button>
        <button className="touch-target px-3 rounded-full border border-[var(--line)] hover:bg-[var(--surface)] disabled:opacity-50 shrink-0" disabled={exporting} onClick={doExport} title="Als PDF mit Notizen exportieren">{exporting ? '…' : 'PDF'}</button>
      </div>
      <Toolbar {...{ tool, setTool, color, setColor, size, setSize, penOnly, setPenOnly, fingers, setFingers, locked, setLocked, undo, redo, zoom: z, setZoom }}
        canUndo={past.current.length > 0} canRedo={future.current.length > 0} onImage={addImage} />
      {activeTb && activePg && (tool === 'text' || tool === 'select') && <TextBar box={activeTb}
        onPatch={pt => { patchBox(activePg, activeTb.id, pt); const { size, color: col, font, lh, bold, italic } = { ...activeTb, ...pt }; saveTextDef({ size, color: col, font, lh, bold, italic }); }}
        onDelete={() => { change(activePg, c => ({ ...c, textBoxes: c.textBoxes.filter(t => t.id !== activeTb.id) })); setActiveBox(null); }}
        onDone={() => { (document.activeElement as HTMLElement | null)?.blur?.(); setActiveBox(null); }} />}
      <div ref={scroller} style={penOnly || locked ? { touchAction: 'none' } : undefined} className={`flex-1 overflow-auto bg-[var(--surface)] p-4 ${hefter ? "pl-16" : ""}`}>
        {pages.map(p => { const pw = p.w ?? LW, ph = p.h ?? LH, c = cur(p), src = p.srcPage ?? p.index + 1, pageLinks = links.filter(l => l.fromPage === p.index); return (
          <div key={p.id} id={`pg-${p.index}`} className="relative mx-auto mb-6" style={{ width: pw * z, height: ph * z }} onPointerDownCapture={() => (activePage.current = p.index)}>
            <div className="absolute inset-0 origin-top-left shadow-xl" style={{ width: pw, height: ph, transform: `scale(${z})`, background: isPdf ? '#fff' : '#fffdf7' }}>
              {isPdf && doc.pdfBlobId && src > 0 ? <PdfPage blobId={doc.pdfBlobId} pageNumber={src} w={pw} h={ph} scale={z * dpr} /> : <PaperBackground type={p.paper ?? (isPdf ? 'blank' : doc.paper)} />}
              {hefter && <><PageHoles /><BinderSpine color={subjColor} /></>}
              <ImageLayer images={c.images ?? []} live={live} />
              <InkCanvas content={c} w={pw} h={ph} tool={tool} color={color} size={size} penOnly={penOnly} scale={z * dpr}
                onChange={fn => change(p, fn)} onTextAt={(x, y) => addText(p, x, y)} />
              {c.textBoxes.map(t => {
                const l = live?.id === t.id ? live : null, selecting = tool === 'select', active = activeBox?.id === t.id;
                const w = Math.max(80, t.w + (l?.dw ?? 0)), mh = Math.max(0, (t.h ?? 0) + (l?.dh ?? 0));
                return (
                <div key={t.id} className="absolute" style={{ left: t.x + (l?.dx ?? 0), top: t.y + (l?.dy ?? 0), width: w, pointerEvents: tool === 'text' || selecting || active ? 'auto' : 'none' }}>
                  <textarea defaultValue={t.text} rows={1} placeholder="Text…" readOnly={selecting}
                    ref={el => { if (!el) return; el.style.height = 'auto'; el.style.height = Math.max(el.scrollHeight, mh) + 'px'; if (focusBox === t.id) setTimeout(() => { el.focus(); setFocusBox(null); }, 30); }}
                    className={`block w-full bg-transparent outline-none resize-none overflow-hidden border border-dashed ${active || selecting ? 'border-blue-400/70' : 'border-transparent focus:border-blue-400'}`}
                    style={{ fontFamily: fontFamily(t.font), fontSize: t.size, lineHeight: t.lh ?? 1.4, fontWeight: t.bold ? 700 : 400, fontStyle: t.italic ? 'italic' : 'normal', color: t.color, minHeight: mh, cursor: selecting ? 'move' : undefined, touchAction: selecting ? 'none' : undefined }}
                    onFocus={() => setActiveBox({ pageId: p.id!, id: t.id })}
                    onPointerDown={selecting ? e => { setActiveBox({ pageId: p.id!, id: t.id }); startDrag(e, z, (dx, dy) => setLive({ id: t.id, dx, dy }), (dx, dy) => { setLive(null); if (dx || dy) change(p, cc => ({ ...cc, textBoxes: cc.textBoxes.map(x => x.id === t.id ? { ...x, x: x.x + dx, y: x.y + dy } : x) })); }); } : undefined}
                    onInput={e => { const el = e.currentTarget; el.style.height = 'auto'; el.style.height = Math.max(el.scrollHeight, mh) + 'px'; }}
                    onBlur={e => editText(p, t.id, e.target.value)} />
                  {active && !selecting && <>
                    <div data-nopan className="absolute -left-5 -top-5 w-10 h-10 rounded-full bg-blue-500 text-white grid place-items-center text-lg shadow" style={{ cursor: 'move', touchAction: 'none' }} title="Verschieben"
                      onPointerDown={e => startDrag(e, z, (dx, dy) => setLive({ id: t.id, dx, dy }), (dx, dy) => { setLive(null); if (dx || dy) patchBox(p, t.id, { x: t.x + dx, y: t.y + dy }); })}>✥</div>
                    <div data-nopan className="absolute -right-5 -bottom-5 w-10 h-10 rounded-full bg-blue-500 border-4 border-white shadow" style={{ cursor: 'nwse-resize', touchAction: 'none' }} title="Größe ziehen (Breite und Höhe)"
                      onPointerDown={e => { const h0 = (e.currentTarget.parentElement as HTMLElement).offsetHeight; startDrag(e, z,
                        (dx, dy) => setLive({ id: t.id, dx: 0, dy: 0, dw: Math.max(80 - t.w, dx), dh: Math.max(h0 + dy, 30) - (t.h ?? 0) }),
                        (dx, dy) => { setLive(null); patchBox(p, t.id, { w: Math.max(80, t.w + dx), h: Math.max(30, h0 + dy) }); }); }} />
                  </>}
                </div>); })}
              <SelectLayer content={c} links={pageLinks} z={z} tool={tool} live={live} setLive={setLive} onChange={fn => change(p, fn)}
                onOpenLink={openLink} onDeleteLink={id => db.links.delete(id)} onNewLink={rect => setLinkDraft({ index: p.index, rect })}
                onNewMark={rect => setMarkEdit({ page: p, mark: { id: crypto.randomUUID(), x: rect[0], y: rect[1], w: rect[2], h: rect[3], label: '', at: Date.now() }, isNew: true })} onEditMark={m => setMarkEdit({ page: p, mark: m, isNew: false })} />
            </div>
            <div className="absolute top-2 right-2 z-20 flex items-center gap-1 rounded-xl bg-[var(--bg)]/80 backdrop-blur text-xs text-[var(--muted)]">
              <span className="pl-2">{p.index + 1}/{pages.length}</span>
              <Menu align="right" width="w-60" title="Seite verwalten" button="⋯" className="!min-h-9 !min-w-9 !px-2">
                {close => <>
                  <button className="touch-target px-3 rounded-xl text-left text-[var(--fg)] hover:bg-[var(--surface)]" onClick={() => { close(); insertPage(p.index); }}>➕ Leere Seite davor</button>
                  <button className="touch-target px-3 rounded-xl text-left text-[var(--fg)] hover:bg-[var(--surface)]" onClick={() => { close(); insertPage(p.index + 1); }}>➕ Leere Seite danach</button>
                  {(!isPdf || src === 0) && <label className="flex items-center gap-2 px-3 text-sm text-[var(--fg)]">Papier<select className={`${field} flex-1`} value={p.paper ?? (isPdf ? 'blank' : doc.paper)} onChange={e => db.pages.update(p.id!, { paper: e.target.value as Paper })}>{PAPERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>}
                  <button className="touch-target px-3 rounded-xl text-left text-[var(--fg)] hover:bg-[var(--surface)] disabled:opacity-30" disabled={p.index === 0} onClick={() => { close(); movePage(p, -1); }}>⬆ Nach oben</button>
                  <button className="touch-target px-3 rounded-xl text-left text-[var(--fg)] hover:bg-[var(--surface)] disabled:opacity-30" disabled={p.index === pages.length - 1} onClick={() => { close(); movePage(p, 1); }}>⬇ Nach unten</button>
                  <button className="touch-target px-3 rounded-xl text-left text-red-500 hover:bg-[var(--surface)] disabled:opacity-30" disabled={pages.length < 2} onClick={() => { close(); delPage(p); }}>🗑 Seite löschen</button>
                </>}
              </Menu>
            </div>
          </div>
        ); })}
        <div className="mx-auto flex flex-wrap items-center justify-center gap-2 py-2">
          <div className="flex rounded-xl bg-[var(--bg)] p-1 gap-1">{PAPERS.map(([v, l]) => <button key={v} className={`touch-target px-3 rounded-lg text-sm ${newPaper === v ? 'bg-[var(--accent)] text-black' : 'text-[var(--fg)] hover:bg-[var(--surface)]'}`} onClick={() => setNewPaper(v)}>{l}</button>)}</div>
          <button onClick={addPage} className="touch-target px-6 rounded-xl bg-[var(--accent)] text-black font-medium">+ Leere Seite</button>
          <label className={`touch-target px-5 rounded-xl bg-[var(--bg)] text-[var(--fg)] grid place-items-center cursor-pointer hover:brightness-125 ${appending ? 'opacity-50 pointer-events-none' : ''}`}>{appending ? 'Hänge an…' : '📄 PDF anhängen'}
            <input type="file" hidden accept="application/pdf,.pdf" onChange={e => { doAppend(e.target.files?.[0]); e.target.value = ''; }} /></label>
        </div>
      </div>
      {toast && <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-[92vw] md:max-w-md rounded-2xl bg-[var(--bg)] border border-[var(--line)] shadow-xl px-4 py-3 text-sm" onClick={() => setToast('')}>{toast}</div>}
      {aiPage && <AiDialog doc={doc} page={aiPage} content={cur(aiPage)} autoRun={aiAuto} onClose={() => setAiPage(null)} />}
      {markEdit && <MarkDialog mark={markEdit.mark} isNew={markEdit.isNew} onClose={() => setMarkEdit(null)}
        onSave={m => { const pg = markEdit.page; change(pg, c => ({ ...c, marks: markEdit.isNew ? [...(c.marks ?? []), m] : (c.marks ?? []).map(x => x.id === m.id ? m : x) })); setMarkEdit(null); setToast('🔖 Markiert – siehe „Markierungen“ in der Seitenleiste.'); }}
        onDelete={() => { const pg = markEdit.page; change(pg, c => ({ ...c, marks: (c.marks ?? []).filter(x => x.id !== markEdit.mark.id) })); setMarkEdit(null); }} />}
      {linkDraft && <LinkDialog fromDocId={docId} fromPage={linkDraft.index} rect={linkDraft.rect} onClose={() => setLinkDraft(null)} />}
    </div>
  );
}
