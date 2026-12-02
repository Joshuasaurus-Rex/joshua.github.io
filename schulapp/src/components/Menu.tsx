import { useEffect, useRef, useState } from 'react';

/** Kleines Aufklapp-Menü (schließt bei Klick daneben). children darf eine Funktion sein, die close() bekommt. */
export function Menu({ button, children, align = 'left', width = 'w-64', title, className = '', badge }: {
  button: React.ReactNode; children: React.ReactNode | ((close: () => void) => React.ReactNode);
  align?: 'left' | 'right'; width?: string; title?: string; className?: string; badge?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', h); document.addEventListener('keydown', k);
    return () => { document.removeEventListener('pointerdown', h); document.removeEventListener('keydown', k); };
  }, [open]);
  return (
    <div ref={ref} className="relative shrink-0">
      <button title={title} onClick={() => setOpen(!open)} className={`touch-target relative px-3 rounded-xl hover:bg-[var(--surface)] ${open ? 'bg-[var(--surface)]' : ''} ${className}`}>
        {button}{badge && <i className="absolute top-2 right-1 w-2.5 h-2.5 rounded-full bg-amber-500" />}</button>
      {open && <div className={`absolute z-40 mt-1 ${align === 'right' ? 'right-0' : 'left-0'} ${width} max-w-[92vw] rounded-2xl bg-[var(--bg)] border border-[var(--line)] shadow-2xl p-2 flex flex-col gap-0.5`}>
        {typeof children === 'function' ? children(() => setOpen(false)) : children}</div>}
    </div>
  );
}

export const MenuItem = ({ onClick, children, danger }: { onClick: () => void; children: React.ReactNode; danger?: boolean }) =>
  <button onClick={onClick} className={`w-full text-left touch-target px-3 rounded-xl hover:bg-[var(--surface)] flex items-center gap-3 ${danger ? 'text-red-500' : ''}`}>{children}</button>;
