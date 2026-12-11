import type { Tool } from '../../components/InkCanvas';
import { Menu } from '../../components/Menu';

const I = ({ d, ...r }: { d: string } & React.SVGProps<SVGSVGElement>) => <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...r}><path d={d} /></svg>;
const ICON: Record<string, string> = {
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  select: 'M5 3l14 7-6 2-2 6z', pen: 'M4 20l1-4L16 5a2.1 2.1 0 0 1 3 3L8 19zM14 7l3 3',
  highlighter: 'M9 18l-5 2 2-5 9-9 3 3zM13 7l3 3M4 21h16', eraser: 'M8 20h12M5 15l9-9a2 2 0 0 1 3 0l3 3a2 2 0 0 1 0 3l-7 7H8l-3-3a1.5 1.5 0 0 1 0-1z',
  text: 'M5 6V4h14v2M12 4v16M9 20h6', link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  mark: 'M6 3h12v18l-6-4-6 4zM9 8h6',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9h.01', hand: 'M7 11V6a1.5 1.5 0 0 1 3 0v4M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V12M16 12V9a1.5 1.5 0 0 1 3 0v4a8 8 0 0 1-8 8c-3 0-4-1-6-4l-1.5-3a1.5 1.5 0 0 1 2.5-1.5L7 14',
  stylus: 'M4 20l1-4L16 5a2.1 2.1 0 0 1 3 3L8 19z', line: 'M5 19 19 5', arrow: 'M5 19 19 5M9 5h10v10', rect: 'M4 6h16v12H4z', ellipse: 'M12 5c5 0 9 3 9 7s-4 7-9 7-9-3-9-7 4-7 9-7z',
};
const ic = (k: string) => <I d={ICON[k]} />;
const MAIN: [Tool, string, string][] = [['pen', 'pen', 'Stift (P)'], ['highlighter', 'highlighter', 'Textmarker (H)'], ['eraser', 'eraser', 'Radierer (E)'], ['text', 'text', 'Textfeld (T)'], ['select', 'select', 'Auswahl: Bilder bewegen, Links öffnen (V)'], ['link', 'link', 'Link setzen: Bereich aufziehen (K)'], ['mark', 'mark', 'Markieren: Bereich aufziehen und beschriften – später abfragen/exportieren (M)']];
const SHAPES: [Tool, string][] = [['line', 'Linie (L)'], ['arrow', 'Pfeil (A)'], ['rect', 'Rechteck (R)'], ['ellipse', 'Ellipse (O)']];
export const MARKER_COLORS = ['#facc15', '#4ade80', '#f472b6', '#fb923c', '#38bdf8', '#c084fc', '#f87171', '#e5e7eb'];
export const COLORS = ['#111111', '#1d4ed8', '#dc2626', '#16a34a', '#ea8f00', '#7c3aed', '#0891b2', '#db2777'];

interface Props {
  tool: Tool; setTool: (t: Tool) => void; color: string; setColor: (c: string) => void; size: number; setSize: (s: number) => void;
  penOnly: boolean; setPenOnly: (b: boolean) => void; locked: boolean; setLocked: (b: boolean) => void; fingers: 0 | 1 | 2; setFingers: (n: 0 | 1 | 2) => void; undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean;
  zoom: number; setZoom: (z: number | null) => void; onImage: (f: File) => void;
}
const btn = (on = false) => `touch-target w-11 grid place-items-center rounded-full hover:bg-[var(--surface)] disabled:opacity-30 ${on ? 'bg-[var(--accent)] text-black hover:bg-[var(--accent)]' : 'text-[var(--fg)]'}`;
const Sep = () => <span className="w-px h-6 bg-[var(--line)] mx-1.5 shrink-0" />;

export function Toolbar(p: Props) {
  const shape = SHAPES.find(([t]) => t === p.tool);
  return (
    <div className="flex items-center gap-0.5 px-2 py-1 border-y border-[var(--line)] overflow-x-auto">
      <button className={btn()} disabled={!p.canUndo} onClick={p.undo} title="Rückgängig (Strg+Z)">{ic('undo')}</button>
      <button className={btn()} disabled={!p.canRedo} onClick={p.redo} title="Wiederholen (Strg+Y)">{ic('redo')}</button>
      <Sep />
      {MAIN.map(([t, k, title]) => <button key={t} className={btn(p.tool === t)} title={title} onClick={() => p.setTool(t)}>{ic(k)}</button>)}
      <label className={`${btn()} cursor-pointer`} title="Bild einfügen">{ic('image')}<input type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; if (f) p.onImage(f); e.target.value = ''; }} /></label>
      <Menu width="w-44" title="Formen" className={`!px-0 w-11 grid place-items-center !rounded-full ${shape ? '!bg-[var(--accent)] text-black' : ''}`} button={ic(shape?.[0] ?? 'rect')}>
        {close => SHAPES.map(([t, title]) => <button key={t} className={`touch-target px-3 rounded-xl hover:bg-[var(--surface)] text-left flex gap-3 items-center ${p.tool === t ? 'bg-[var(--surface)]' : ''}`} onClick={() => { p.setTool(t); close(); }}>{ic(t)}{title.replace(/ \(.\)/, '')}</button>)}
      </Menu>
      <Sep />
      <Menu width="w-60" title="Farbe" className="!px-2" button={<i className="block w-7 h-7 rounded-full ring-2 ring-[var(--line)]" style={{ background: p.color }} />}>
        <div className="grid grid-cols-4 gap-2 p-1">
          {(p.tool === 'highlighter' ? MARKER_COLORS : COLORS).map(c => <button key={c} aria-label={c} onClick={() => p.setColor(c)} className="touch-target grid place-items-center"><span className={`w-8 h-8 rounded-full border border-[var(--line)] ${p.color === c ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg)]' : ''}`} style={{ background: c }} /></button>)}
        </div>
        <label className="flex items-center gap-3 px-2 text-sm">Eigene Farbe <input type="color" className="w-10 h-10 bg-transparent" value={p.color} onChange={e => p.setColor(e.target.value)} /></label>
      </Menu>
      <input type="range" min={p.tool === 'highlighter' ? 10 : 1} max={p.tool === 'highlighter' ? 70 : 30} step={1} value={p.size} onChange={e => p.setSize(Number(e.target.value))} title={`Strichstärke ${p.size}`} className="w-28 h-10 mx-1 accent-[var(--accent)] shrink-0" />
      <span className="flex-1 min-w-2" />
      <button className={btn(p.locked)} onClick={() => p.setLocked(!p.locked)} title={p.locked ? 'Blatt fixiert: Finger bewegen nichts (tippen = lösen)' : 'Blatt fixieren (Finger bewegen es nicht mehr)'}><b className="text-base">{p.locked ? '🔒' : '🔓'}</b></button>
      <button className={btn()} onClick={() => p.setFingers(p.fingers === 2 ? 1 : 2)} title={['Hand gesperrt: Finger bewegen nichts', 'Ein Finger scrollt das Blatt', 'Zwei Finger scrollen/zoomen, ein Finger oder Handballen tut nichts'][p.fingers] + ' (tippen = umschalten)'}><b className="text-sm">{['✋0', '☝1', '✌2'][p.fingers]}</b></button>
      <button className={btn()} onClick={() => p.setPenOnly(!p.penOnly)} title={p.penOnly ? 'Nur der Stift zeichnet, Finger bewegt das Blatt (tippen = Finger zeichnet auch)' : 'Finger zeichnet auch (tippen = nur Stift)'}>{p.penOnly ? ic('stylus') : ic('hand')}</button>
      <Sep />
      <button className={btn()} onClick={() => p.setZoom(p.zoom - 0.1)} title="Verkleinern">−</button>
      <button className="touch-target px-2 rounded-full hover:bg-[var(--surface)] text-sm tabular-nums" onClick={() => p.setZoom(null)} title="An Breite anpassen">{Math.round(p.zoom * 100)}%</button>
      <button className={btn()} onClick={() => p.setZoom(p.zoom + 0.1)} title="Vergrößern">+</button>
    </div>
  );
}
