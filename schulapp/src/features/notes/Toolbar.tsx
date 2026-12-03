import type { Tool } from '../../components/InkCanvas';
import { Menu } from '../../components/Menu';

const MAIN: [Tool, string, string][] = [['select', '↖', 'Auswahl: Bilder bewegen, Links öffnen (V)'], ['pen', '✒️', 'Stift (P)'], ['highlighter', '🖍️', 'Textmarker (H)'], ['eraser', '🧽', 'Radierer (E)'], ['text', 'T', 'Textfeld (T)'], ['link', '🔗', 'Link setzen: Bereich aufziehen (K)']];
const SHAPES: [Tool, string, string][] = [['line', '╱', 'Linie (L)'], ['arrow', '➜', 'Pfeil (A)'], ['rect', '▭', 'Rechteck (R)'], ['ellipse', '◯', 'Ellipse (O)']];
const COLORS = ['#111111', '#1d4ed8', '#dc2626', '#16a34a', '#ea8f00', '#7c3aed', '#0891b2', '#db2777'];
const SIZES = [3, 5, 9];

interface Props {
  tool: Tool; setTool: (t: Tool) => void; color: string; setColor: (c: string) => void; size: number; setSize: (s: number) => void;
  penOnly: boolean; setPenOnly: (b: boolean) => void; undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean;
  zoom: number; setZoom: (z: number | null) => void; onImage: (f: File) => void;
}
const btn = (on = false) => `touch-target rounded-xl px-3 text-lg hover:bg-[var(--surface)] disabled:opacity-30 ${on ? 'bg-[var(--surface)] ring-1 ring-[var(--accent)]' : ''}`;
const Sep = () => <span className="w-px h-7 bg-[var(--line)] mx-1 shrink-0" />;

export function Toolbar(p: Props) {
  const shape = SHAPES.find(([t]) => t === p.tool);
  return (
    <div className="flex items-center gap-0.5 px-2 py-1 border-b border-[var(--line)] overflow-x-auto">
      <button className={btn()} disabled={!p.canUndo} onClick={p.undo} title="Rückgängig (Strg+Z)">↶</button>
      <button className={btn()} disabled={!p.canRedo} onClick={p.redo} title="Wiederholen (Strg+Y)">↷</button>
      <Sep />
      {MAIN.map(([t, icon, title]) => <button key={t} className={btn(p.tool === t)} title={title} onClick={() => p.setTool(t)}>{icon}</button>)}
      <label className={`${btn()} grid place-items-center cursor-pointer`} title="Bild einfügen">🖼<input type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; if (f) p.onImage(f); e.target.value = ''; }} /></label>
      <Menu width="w-44" title="Formen" className={shape ? 'ring-1 ring-[var(--accent)] bg-[var(--surface)]' : ''} button={<span className="text-lg">{shape?.[1] ?? '▭'}</span>}>
        {close => SHAPES.map(([t, icon, title]) => <button key={t} className={`${btn(p.tool === t)} text-left flex gap-3 !text-base`} onClick={() => { p.setTool(t); close(); }}><span className="w-6 text-center">{icon}</span>{title.replace(/ \(.\)/, '')}</button>)}
      </Menu>
      <Sep />
      <Menu width="w-56" title="Farbe & Stärke" button={<span className="flex items-center gap-2"><i className="w-6 h-6 rounded-full border border-[var(--line)]" style={{ background: p.color }} /><i className="rounded-full bg-current" style={{ width: p.size + 4, height: p.size + 4 }} /></span>}>
        <div className="grid grid-cols-4 gap-2 p-1">
          {COLORS.map(c => <button key={c} aria-label={c} onClick={() => p.setColor(c)} className="touch-target grid place-items-center"><span className={`w-8 h-8 rounded-full border border-[var(--line)] ${p.color === c ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg)]' : ''}`} style={{ background: c }} /></button>)}
        </div>
        <label className="flex items-center gap-3 px-2 text-sm">Eigene Farbe <input type="color" className="w-10 h-10 bg-transparent" value={p.color} onChange={e => p.setColor(e.target.value)} /></label>
        <input type="range" min={1} max={30} value={p.size} onChange={e => p.setSize(Number(e.target.value))} className="w-full h-10 accent-[var(--accent)]" />
        <div className="flex gap-1 p-1 border-t border-[var(--line)] pt-2">{SIZES.map(s => <button key={s} className={`${btn(p.size === s)} flex-1`} onClick={() => p.setSize(s)}><span className="inline-block rounded-full bg-current align-middle" style={{ width: s + 4, height: s + 4 }} /></button>)}</div>
      </Menu>
      <label className="flex items-center gap-2 px-1 shrink-0" title="Strichstärke"><i className="rounded-full bg-current shrink-0" style={{ width: Math.min(p.size, 24) + 2, height: Math.min(p.size, 24) + 2 }} /><input type="range" min={1} max={30} step={1} value={p.size} onChange={e => p.setSize(Number(e.target.value))} className="w-28 h-10 accent-[var(--accent)]" /></label>
      <span className="flex-1 min-w-4" />
      <button className={btn(p.penOnly)} onClick={() => p.setPenOnly(!p.penOnly)} title={p.penOnly ? 'Nur Stift zeichnet, Finger scrollt (Handballenschutz)' : 'Finger zeichnet auch'}>{p.penOnly ? '🖊️' : '☝️'}</button>
      <Sep />
      <button className={btn()} onClick={() => p.setZoom(p.zoom - 0.1)} title="Verkleinern">−</button>
      <button className={`${btn()} text-sm tabular-nums`} onClick={() => p.setZoom(null)} title="An Breite anpassen">{Math.round(p.zoom * 100)}%</button>
      <button className={btn()} onClick={() => p.setZoom(p.zoom + 0.1)} title="Vergrößern">+</button>
    </div>
  );
}
