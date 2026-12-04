import { useRef, useState } from 'react';
import { setSig } from '../../lib/signature';

/** Unterschrift mit S-Pen/Finger/Maus zeichnen; wird zugeschnitten als transparentes PNG gespeichert. */
export function SignaturePad({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const last = useRef<[number, number] | null>(null);
  const [empty, setEmpty] = useState(true);
  const W = 800, H = 300;
  const pt = (e: React.PointerEvent): [number, number] => { const r = ref.current!.getBoundingClientRect(); return [(e.clientX - r.left) * (W / r.width), (e.clientY - r.top) * (H / r.height)]; };
  const down = (e: React.PointerEvent) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* egal */ } last.current = pt(e); };
  const move = (e: React.PointerEvent) => {
    if (!last.current) return; const g = ref.current!.getContext('2d')!, [x, y] = pt(e), [px, py] = last.current;
    g.strokeStyle = '#111'; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 2 + (e.pointerType === 'pen' ? e.pressure * 3 : 1.5);
    g.beginPath(); g.moveTo(px, py); g.lineTo(x, y); g.stroke(); last.current = [x, y]; setEmpty(false);
  };
  const up = () => { last.current = null; };
  const clear = () => { ref.current!.getContext('2d')!.clearRect(0, 0, W, H); setEmpty(true); };
  const save = () => {
    const c = ref.current!, g = c.getContext('2d')!, d = g.getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 <= x0) return; const m = 6; x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(W, x1 + m); y1 = Math.min(H, y1 + m);
    const o = document.createElement('canvas'); o.width = x1 - x0; o.height = y1 - y0; o.getContext('2d')!.drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
    setSig(o.toDataURL('image/png')); onSaved(); onClose();
  };
  return (
    <div className="fixed inset-0 z-50 bg-black/60 grid place-items-center p-4" onClick={onClose}>
      <div className="w-full max-w-2xl rounded-2xl bg-[var(--bg)] border border-[var(--line)] p-4 flex flex-col gap-3" onClick={e => e.stopPropagation()}>
        <div className="flex items-center"><h2 className="font-semibold flex-1">Unterschrift zeichnen</h2><button className="touch-target px-3" onClick={onClose}>✕</button></div>
        <canvas ref={ref} width={W} height={H} className="w-full rounded-xl bg-white border border-[var(--line)]" style={{ touchAction: 'none', aspectRatio: `${W}/${H}` }}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
        <p className="text-xs text-[var(--muted)]">Mit dem Stift in das weiße Feld unterschreiben. Sie wird nur auf diesem Gerät gespeichert und beim Erzeugen unten links in den Nachweis eingesetzt.</p>
        <div className="flex gap-2"><button className="touch-target px-4 rounded-xl bg-[var(--surface)]" onClick={clear}>Neu</button><span className="flex-1" />
          <button className="touch-target px-5 rounded-xl bg-[var(--accent)] text-black font-medium disabled:opacity-40" disabled={empty} onClick={save}>Speichern</button></div>
      </div>
    </div>
  );
}
