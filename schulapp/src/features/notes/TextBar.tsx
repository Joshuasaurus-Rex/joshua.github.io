import type { TextBox } from '../../db/schema';
import { FONTS, LINE_HEIGHTS } from '../../lib/text';
import { COLORS } from './Toolbar';

const chip = (on = false) => `touch-target min-w-11 px-2 rounded-lg grid place-items-center shrink-0 hover:bg-[var(--surface)] ${on ? 'bg-[var(--accent)] text-black hover:bg-[var(--accent)]' : 'text-[var(--fg)]'}`;
const Sep = () => <span className="w-px h-6 bg-[var(--line)] mx-1 shrink-0" />;

/** Format-Leiste für das aktive Textfeld: Schriftart, Größe, Farbe, Zeilenabstand, Fett/Kursiv. */
export function TextBar({ box, onPatch, onDelete, onDone }: { box: TextBox; onPatch: (p: Partial<TextBox>) => void; onDelete: () => void; onDone: () => void }) {
  const lh = box.lh ?? 1.4;
  const nextLh = (d: 1 | -1) => { const i = LINE_HEIGHTS.findIndex(v => v >= lh - 0.001); onPatch({ lh: LINE_HEIGHTS[Math.max(0, Math.min(LINE_HEIGHTS.length - 1, (i < 0 ? 2 : i) + d))] }); };
  return (
    // Knöpfe nehmen dem Textfeld den Fokus nicht (preventDefault), Auswahlfelder schon
    <div className="flex items-center gap-1 px-2 py-1 border-b border-[var(--line)] overflow-x-auto bg-[var(--bg)]" onPointerDown={e => { if (!(e.target as HTMLElement).closest('select,input')) e.preventDefault(); }}>
      <span className="text-xs text-[var(--muted)] shrink-0 px-1">Text</span>
      <select className="touch-target rounded-lg bg-[var(--surface)] px-2 shrink-0" value={box.font ?? 'sans'} onChange={e => onPatch({ font: e.target.value as TextBox['font'] })}>{FONTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      <Sep />
      <button className={chip()} onClick={() => onPatch({ size: Math.max(12, box.size - 2) })} title="Kleiner">A−</button>
      <input type="range" min={12} max={140} value={box.size} onChange={e => onPatch({ size: +e.target.value })} className="w-24 accent-[var(--accent)] shrink-0" title="Schriftgröße" />
      <button className={chip()} onClick={() => onPatch({ size: Math.min(140, box.size + 2) })} title="Größer">A+</button>
      <span className="text-xs tabular-nums text-[var(--muted)] w-9 shrink-0">{Math.round(box.size * 0.48)} pt</span>
      <Sep />
      <button className={chip(!!box.bold)} onClick={() => onPatch({ bold: !box.bold })} title="Fett"><b>B</b></button>
      <button className={chip(!!box.italic)} onClick={() => onPatch({ italic: !box.italic })} title="Kursiv"><i>I</i></button>
      <Sep />
      <span className="text-xs text-[var(--muted)] shrink-0" title="Zeilenabstand">↕</span>
      <button className={chip()} onClick={() => nextLh(-1)} title="Zeilenabstand enger">−</button>
      <span className="text-sm tabular-nums w-8 text-center shrink-0">{String(lh).replace('.', ',')}</span>
      <button className={chip()} onClick={() => nextLh(1)} title="Zeilenabstand weiter">+</button>
      <Sep />
      {COLORS.map(c => <button key={c} aria-label={c} className="touch-target w-9 grid place-items-center shrink-0" onClick={() => onPatch({ color: c })}><span className={`w-6 h-6 rounded-full border border-[var(--line)] ${box.color === c ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--bg)]' : ''}`} style={{ background: c }} /></button>)}
      <input type="color" value={box.color} onChange={e => onPatch({ color: e.target.value })} className="w-9 h-9 bg-transparent shrink-0" title="Eigene Farbe" />
      <Sep />
      <button className={`${chip()} text-red-500`} onClick={onDelete} title="Textfeld löschen">🗑</button>
      <button className="touch-target px-4 rounded-full bg-[var(--accent)] text-black font-medium shrink-0" onClick={onDone}>Fertig</button>
    </div>
  );
}
