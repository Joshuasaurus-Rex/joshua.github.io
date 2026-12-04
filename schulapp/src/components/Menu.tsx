import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/** Kleines Aufklapp-Menü. Das Fenster liegt über allem (Portal + fixed), wird also weder von Leisten abgeschnitten noch von Seiten verdeckt. */
export function Menu({ button, children, align = 'left', width = 'w-64', title, className = '', badge }: {
  button: React.ReactNode; children: React.ReactNode | ((close: () => void) => React.ReactNode);
  align?: 'left' | 'right'; width?: string; title?: string; className?: string; badge?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null), pop = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; maxH: number }>({ top: 0, left: 0, maxH: 600 });
  const wpx = (Number(/w-(\d+)/.exec(width)?.[1] ?? 64)) * 4;
  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const r = ref.current.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight, w = Math.min(wpx, vw * 0.92);
    const left = align === 'right' ? r.right - w : r.left;
    setPos({ top: r.bottom + 4, left: Math.max(8, Math.min(left, vw - w - 8)), maxH: vh - r.bottom - 16 });
  }, [open, align, wpx]);
  useEffect(() => {
    if (!open) return;
    const h = (e: PointerEvent) => { const t = e.target as Node; if (!ref.current?.contains(t) && !pop.current?.contains(t)) setOpen(false); };
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const close = () => setOpen(false);
    document.addEventListener('pointerdown', h); document.addEventListener('keydown', k); window.addEventListener('resize', close);
    return () => { document.removeEventListener('pointerdown', h); document.removeEventListener('keydown', k); window.removeEventListener('resize', close); };
  }, [open]);
  return (
    <div ref={ref} className="relative shrink-0">
      <button title={title} onClick={() => setOpen(!open)} className={`touch-target relative px-3 rounded-xl hover:bg-[var(--surface)] ${open ? 'bg-[var(--surface)]' : ''} ${className}`}>
        {button}{badge && <i className="absolute top-2 right-1 w-2.5 h-2.5 rounded-full bg-amber-500" />}</button>
      {open && createPortal(
        <div ref={pop} style={{ position: 'fixed', top: pos.top, left: pos.left, maxHeight: pos.maxH, width: wpx }} className="z-[70] max-w-[92vw] overflow-y-auto rounded-2xl bg-[var(--bg)] border border-[var(--line)] shadow-2xl p-2 flex flex-col gap-0.5">
          {typeof children === 'function' ? children(() => setOpen(false)) : children}</div>, document.body)}
    </div>
  );
}

export const MenuItem = ({ onClick, children, danger }: { onClick: () => void; children: React.ReactNode; danger?: boolean }) =>
  <button onClick={onClick} className={`w-full text-left touch-target px-3 rounded-xl hover:bg-[var(--surface)] flex items-center gap-3 ${danger ? 'text-red-500' : ''}`}>{children}</button>;
