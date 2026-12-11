import { useEffect, useRef } from 'react';
import { getStroke } from 'perfect-freehand';
import type { PageContent, Shape, Stroke } from '../db/schema';
import { hitShape, hitStroke } from '../lib/geometry';

export const LW = 1240, LH = 1754; // Standard-Notizseite (A4 @ 150 dpi)
const DW = LW, DH = LH;
export type Tool = 'select' | 'pen' | 'highlighter' | 'eraser' | 'line' | 'arrow' | 'rect' | 'ellipse' | 'text' | 'link' | 'mark';
const SHAPE_TOOLS = ['line', 'arrow', 'rect', 'ellipse'];

interface Props {
  content: PageContent;
  tool: Tool; color: string; size: number;
  penOnly: boolean;          // true: Finger zeichnet nicht (Palm Rejection)
  w?: number; h?: number;    // logische Seitengröße
  scale: number;             // Zoom × DPR für scharfe Darstellung
  onChange: (fn: (c: PageContent) => PageContent) => void;
  onTextAt: (x: number, y: number) => void;
}

// Textmarker: gleichmäßig breit, flache Enden; Stift: druckabhängig
export const strokeOpts = (s: Pick<Stroke, 'tool' | 'size'>) => s.tool === 'highlighter'
  ? { size: s.size, thinning: 0, smoothing: 0.5, streamline: 0.5, simulatePressure: false, start: { cap: false }, end: { cap: false } }
  : { size: s.size, thinning: 0.6, smoothing: 0.55, streamline: 0.4, simulatePressure: false };
// Textmarker unter die Schrift legen
export const inkOrder = (a: Stroke[]) => [...a.filter(s => s.tool === 'highlighter'), ...a.filter(s => s.tool !== 'highlighter')];
export const HL_ALPHA = 0.4;

export const outline = (s: Stroke) => {
  const o = getStroke(s.points, strokeOpts(s));
  if (!o.length) return null;
  const p = new Path2D(); p.moveTo(o[0][0], o[0][1]);
  for (let i = 1; i < o.length; i++) p.lineTo(o[i][0], o[i][1]);
  p.closePath(); return p;
};

export const drawShape = (g: CanvasRenderingContext2D, s: Shape) => {
  g.strokeStyle = s.color; g.lineWidth = s.size; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath();
  if (s.type === 'rect') g.rect(Math.min(s.x1, s.x2), Math.min(s.y1, s.y2), Math.abs(s.x2 - s.x1), Math.abs(s.y2 - s.y1));
  else if (s.type === 'ellipse') g.ellipse((s.x1 + s.x2) / 2, (s.y1 + s.y2) / 2, Math.abs(s.x2 - s.x1) / 2, Math.abs(s.y2 - s.y1) / 2, 0, 0, Math.PI * 2);
  else {
    g.moveTo(s.x1, s.y1); g.lineTo(s.x2, s.y2);
    if (s.type === 'arrow') {
      const a = Math.atan2(s.y2 - s.y1, s.x2 - s.x1), h = 12 + s.size * 2;
      for (const d of [-0.5, 0.5]) { g.moveTo(s.x2, s.y2); g.lineTo(s.x2 - h * Math.cos(a + d), s.y2 - h * Math.sin(a + d)); }
    }
  }
  g.stroke();
};

export function InkCanvas({ content, tool, color, size, penOnly, scale, onChange, onTextAt, w: LW = DW, h: LH = DH }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const contentRef = useRef(content); contentRef.current = content;
  const work = useRef<PageContent | null>(null);      // Arbeitskopie während Radieren
  const liveStroke = useRef<Stroke | null>(null);
  const liveShape = useRef<Shape | null>(null);
  const erased = useRef(new Set<string>());
  const raf = useRef(0);

  const draw = () => {
    const c = ref.current; if (!c) return;
    const g = c.getContext('2d')!;
    g.setTransform(scale, 0, 0, scale, 0, 0); g.clearRect(0, 0, LW, LH);
    const src = work.current ?? contentRef.current;
    const strokes = liveStroke.current ? [...src.strokes, liveStroke.current] : src.strokes;
    for (const s of inkOrder(strokes)) {
      const p = outline(s); if (!p) continue;
      g.globalAlpha = s.tool === 'highlighter' ? HL_ALPHA : 1; g.fillStyle = s.color; g.fill(p);
    }
    g.globalAlpha = 1;
    for (const s of src.shapes) drawShape(g, s);
    if (liveShape.current) drawShape(g, liveShape.current);
  };
  const schedule = () => { cancelAnimationFrame(raf.current); raf.current = requestAnimationFrame(draw); };
  useEffect(draw, [content, scale]);

  const pos = (clientX: number, clientY: number, pressure: number, type: string): [number, number, number] => {
    const r = ref.current!.getBoundingClientRect();
    return [(clientX - r.left) * (LW / r.width), (clientY - r.top) * (LH / r.height), type === 'pen' ? pressure || 0.5 : 0.5];
  };

  const erase = (x: number, y: number) => {
    const w = work.current!; const R = 16;
    const hs = w.strokes.filter(s => hitStroke(s, x, y, R)), hh = w.shapes.filter(s => hitShape(s, x, y, R));
    if (!hs.length && !hh.length) return;
    hs.forEach(s => erased.current.add(s.id)); hh.forEach(s => erased.current.add(s.id));
    work.current = { ...w, strokes: w.strokes.filter(s => !hs.includes(s)), shapes: w.shapes.filter(s => !hh.includes(s)) }; schedule();
  };
  // Radierer: Werkzeug, Stift-Radierende (Bit 32) oder gedrückter S-Pen-Knopf / rechte Maustaste (Bit 2)
  const erasing = (e: React.PointerEvent) => tool === 'eraser' || (e.buttons & 32) !== 0 || (e.buttons & 2) !== 0 || e.button === 5;

  const down = (e: React.PointerEvent) => {
    if (penOnly && e.pointerType === 'touch') return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignorieren */ }
    const [x, y, p] = pos(e.clientX, e.clientY, e.pressure, e.pointerType);
    if (tool === 'text') return onTextAt(x, y);
    if (erasing(e)) { work.current = contentRef.current; erased.current = new Set(); return erase(x, y); }
    if (SHAPE_TOOLS.includes(tool))
      liveShape.current = { id: crypto.randomUUID(), type: tool as Shape['type'], x1: x, y1: y, x2: x, y2: y, color, size };
    else
      liveStroke.current = { id: crypto.randomUUID(), tool: tool as 'pen' | 'highlighter', color, size, points: [[x, y, p]] };
  };
  const move = (e: React.PointerEvent) => {
    if (e.buttons === 0 && e.pointerType !== 'pen') return;
    if (work.current) { const [x, y] = pos(e.clientX, e.clientY, 0, 'mouse'); return erase(x, y); }
    if (liveShape.current) { const [x, y] = pos(e.clientX, e.clientY, 0, 'mouse'); liveShape.current.x2 = x; liveShape.current.y2 = y; return schedule(); }
    const s = liveStroke.current; if (!s) return;
    // Coalesced Events: alle Zwischenpunkte des S-Pens für flüssige Linien
    for (const ev of e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) s.points.push(pos(ev.clientX, ev.clientY, ev.pressure, e.pointerType));
    schedule();
  };
  const up = () => {
    if (work.current) {
      const ids = erased.current; work.current = null;
      if (ids.size) onChange(c => ({ ...c, strokes: c.strokes.filter(s => !ids.has(s.id)), shapes: c.shapes.filter(s => !ids.has(s.id)) })); else schedule();
    } else if (liveStroke.current) {
      const s = liveStroke.current; liveStroke.current = null;
      if (s.tool === 'highlighter' && s.points.length > 3) {   // fast gerade → exakt waagerecht/gerade ziehen
        const a = s.points[0], b = s.points[s.points.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const dev = Math.max(...s.points.map(q => Math.abs((b[0] - a[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (b[1] - a[1])) / (L || 1)));
        if (L > 40 && dev < Math.max(8, L * 0.06)) {
          const y = Math.abs(b[1] - a[1]) < L * 0.15 ? (a[1] + b[1]) / 2 : null;
          s.points = [[a[0], y ?? a[1], 0.5], [b[0], y ?? b[1], 0.5]];
        }
      } onChange(c => ({ ...c, strokes: [...c.strokes, s] })); }
    else if (liveShape.current) {
      const s = liveShape.current; liveShape.current = null;
      if (Math.hypot(s.x2 - s.x1, s.y2 - s.y1) > 6) onChange(c => ({ ...c, shapes: [...c.shapes, s] })); else schedule();
    }
  };

  return (
    <canvas ref={ref} width={LW * scale} height={LH * scale}
      className="absolute inset-0 w-full h-full"
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={e => e.preventDefault()}
      style={{ touchAction: 'none', cursor: tool === 'text' ? 'text' : 'crosshair', pointerEvents: tool === 'select' || tool === 'link' || tool === 'mark' ? 'none' : 'auto' }} />
  );
}
