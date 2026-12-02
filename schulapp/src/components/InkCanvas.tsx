import { useEffect, useRef } from 'react';
import { getStroke } from 'perfect-freehand';
import type { Stroke } from '../db/schema';

interface Props {
  strokes: Stroke[];
  onCommit: (s: Stroke) => void;
  tool: 'pen' | 'highlighter' | 'eraser';
  color: string; size: number;
  width?: number; height?: number;
  /** true: nur Stift zeichnet, Finger scrollt/zoomt (Palm Rejection). */
  penOnly?: boolean;
}

const toPath = (pts: number[][], size: number) => {
  const o = getStroke(pts, { size, thinning: 0.6, smoothing: 0.55, streamline: 0.4, simulatePressure: false });
  if (!o.length) return null;
  const p = new Path2D();
  p.moveTo(o[0][0], o[0][1]);
  for (let i = 1; i < o.length; i++) p.lineTo(o[i][0], o[i][1]);
  p.closePath();
  return p;
};

export function InkCanvas({ strokes, onCommit, tool, color, size, width = 1240, height = 1754, penOnly = true }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef<Stroke | null>(null);
  const strokesRef = useRef(strokes); strokesRef.current = strokes;

  const draw = () => {
    const c = ref.current!, g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height);
    const all = live.current ? [...strokesRef.current, live.current] : strokesRef.current;
    for (const s of all) {
      const p = toPath(s.points, s.size); if (!p) continue;
      g.globalAlpha = s.tool === 'highlighter' ? 0.35 : 1;
      g.globalCompositeOperation = s.tool === 'highlighter' ? 'multiply' : 'source-over';
      g.fillStyle = s.color; g.fill(p);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  };
  useEffect(draw, [strokes]);

  const pt = (e: React.PointerEvent): [number, number, number] => {
    const r = ref.current!.getBoundingClientRect();
    const p = e.pointerType === 'pen' ? e.pressure : 0.5;
    return [(e.clientX - r.left) * (width / r.width), (e.clientY - r.top) * (height / r.height), p];
  };
  const eraseAt = (x: number, y: number) => {
    const hit = strokesRef.current.find(s => s.points.some(([px, py]) => Math.hypot(px - x, py - y) < 14));
    if (hit) onCommit({ ...hit, tool: 'pen', points: [] }); // leere Punkte = Löschmarker (Store entfernt id)
  };

  const down = (e: React.PointerEvent) => {
    if (penOnly && e.pointerType === 'touch') return;      // Handballen/Finger ignorieren
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y, p] = pt(e);
    if (tool === 'eraser' || e.buttons === 32) return void eraseAt(x, y);   // S-Pen-Radierertaste
    live.current = { id: crypto.randomUUID(), tool: tool as 'pen' | 'highlighter', color, size: tool === 'highlighter' ? size * 4 : size, points: [[x, y, p]] };
  };
  const move = (e: React.PointerEvent) => {
    if (e.buttons === 0) return;
    // Coalesced Events = alle Zwischenpunkte des Stifts (240 Hz+) → flüssige Linien
    const evs = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    if (tool === 'eraser' || e.buttons === 32) { const [x, y] = pt(e); return void eraseAt(x, y); }
    if (!live.current) return;
    for (const ev of evs) live.current.points.push(pt({ ...e, clientX: ev.clientX, clientY: ev.clientY, pressure: ev.pressure, pointerType: e.pointerType } as React.PointerEvent));
    requestAnimationFrame(draw);
  };
  const up = () => { if (live.current) { onCommit(live.current); live.current = null; } };

  return (
    <canvas ref={ref} width={width} height={height} className="ink-surface absolute inset-0 w-full h-full"
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      style={{ touchAction: penOnly ? 'pan-x pan-y pinch-zoom' : 'none' }} />
  );
}
