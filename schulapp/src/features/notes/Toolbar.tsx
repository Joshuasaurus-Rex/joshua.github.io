import type { Tool } from '../../components/InkCanvas';

const TOOLS: [Tool, string, string][] = [
  ['pen', '✒️', 'Stift (P)'], ['highlighter', '🖍️', 'Textmarker (H)'], ['eraser', '🧽', 'Radierer (E)'],
  ['line', '╱', 'Linie (L)'], ['arrow', '➜', 'Pfeil (A)'], ['rect', '▭', 'Rechteck (R)'], ['ellipse', '◯', 'Ellipse (O)'], ['text', 'T', 'Textfeld (T)'],
];
const COLORS = ['#111111', '#1d4ed8', '#dc2626', '#16a34a', '#ea8f00'];
const SIZES = [3, 5, 9];

interface Props {
  tool: Tool; setTool: (t: Tool) => void; color: string; setColor: (c: string) => void; size: number; setSize: (s: number) => void;
  penOnly: boolean; setPenOnly: (b: boolean) => void; undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean;
  zoom: number; setZoom: (z: number | null) => void;
}
const btn = (on = false) => `touch-target rounded-xl px-3 text-lg hover:bg-[var(--surface)] disabled:opacity-30 ${on ? 'bg-[var(--surface)] ring-1 ring-[var(--accent)]' : ''}`;

export function Toolbar(p: Props) {
  return (
    <div className="flex items-center gap-1 px-2 py-1 border-b border-[var(--line)] overflow-x-auto whitespace-nowrap">
      <button className={btn()} disabled={!p.canUndo} onClick={p.undo} title="Rückgängig (Strg+Z)">↶</button>
      <button className={btn()} disabled={!p.canRedo} onClick={p.redo} title="Wiederholen (Strg+Y)">↷</button>
      <span className="w-px h-8 bg-[var(--line)] mx-1" />
      {TOOLS.map(([t, icon, title]) => <button key={t} className={btn(p.tool === t)} title={title} onClick={() => p.setTool(t)}>{icon}</button>)}
      <span className="w-px h-8 bg-[var(--line)] mx-1" />
      {COLORS.map(c => <button key={c} aria-label={c} onClick={() => p.setColor(c)} className="touch-target grid place-items-center">
        <span className={`w-7 h-7 rounded-full border ${p.color === c ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg)]' : ''}`} style={{ background: c }} /></button>)}
      <input type="color" className="w-10 h-10 bg-transparent" value={p.color} onChange={e => p.setColor(e.target.value)} />
      <span className="w-px h-8 bg-[var(--line)] mx-1" />
      {SIZES.map(s => <button key={s} className={btn(p.size === s)} onClick={() => p.setSize(s)}><span className="inline-block rounded-full bg-current align-middle" style={{ width: s + 4, height: s + 4 }} /></button>)}
      <span className="flex-1" />
      <button className={btn(p.penOnly)} onClick={() => p.setPenOnly(!p.penOnly)} title="Handballenerkennung: nur Stift zeichnet, Finger scrollt">{p.penOnly ? '🖊️ nur Stift' : '☝️ Finger aktiv'}</button>
      <button className={btn()} onClick={() => p.setZoom(p.zoom - 0.1)}>−</button>
      <button className={btn()} onClick={() => p.setZoom(null)} title="An Breite anpassen">{Math.round(p.zoom * 100)}%</button>
      <button className={btn()} onClick={() => p.setZoom(p.zoom + 0.1)}>+</button>
    </div>
  );
}
