import { useState } from 'react';
import type { ImageItem, Link, Mark, PageContent } from '../../db/schema';
import { useBlobUrl } from '../../lib/images';

/** Pointer-Drag mit Zoom-Korrektur (Bewegung in Seiten-Einheiten). */
export function startDrag(e: React.PointerEvent, z: number, onMove: (dx: number, dy: number) => void, onEnd: (dx: number, dy: number, moved: boolean) => void) {
  e.preventDefault(); e.stopPropagation();
  const sx = e.clientX, sy = e.clientY; let moved = false;
  const mv = (ev: PointerEvent) => { const dx = (ev.clientX - sx) / z, dy = (ev.clientY - sy) / z; if (Math.hypot(dx, dy) > 4 / z) moved = true; onMove(dx, dy); };
  const up = (ev: PointerEvent) => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); onEnd((ev.clientX - sx) / z, (ev.clientY - sy) / z, moved); };
  window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
}

export type Live = { id: string; dx: number; dy: number; dw?: number; dh?: number } | null;

function Img({ im, live }: { im: ImageItem; live: Live }) {
  const url = useBlobUrl(im.blobId), l = live?.id === im.id ? live : null;
  return url ? <img src={url} draggable={false} alt="" className="absolute pointer-events-none select-none" style={{ left: im.x + (l?.dx ?? 0), top: im.y + (l?.dy ?? 0), width: im.w + (l?.dw ?? 0), height: (im.h / im.w) * (im.w + (l?.dw ?? 0)) }} /> : null;
}
/** Bilder liegen unter der Tinte (man kann darauf schreiben). */
export const ImageLayer = ({ images, live }: { images: ImageItem[]; live: Live }) => <>{images.map(i => <Img key={i.id} im={i} live={live} />)}</>;

interface SelProps {
  content: PageContent; links: Link[]; z: number; tool: string; live: Live; setLive: (l: Live) => void;
  onChange: (fn: (c: PageContent) => PageContent) => void;
  onOpenLink: (l: Link) => void; onDeleteLink: (id: number) => void; onNewLink: (rect: [number, number, number, number]) => void;
  onNewMark: (rect: [number, number, number, number]) => void; onEditMark: (m: Mark) => void;
}

/** Auswahl-Modus: Bilder verschieben/skalieren/löschen, Links anklicken. Link-Modus: Rechteck aufziehen. */
export function SelectLayer({ content, links, z, tool, live, setLive, onChange, onOpenLink, onDeleteLink, onNewLink, onNewMark, onEditMark }: SelProps) {
  const [sel, setSel] = useState<string | null>(null);
  const [draw, setDraw] = useState<[number, number, number, number] | null>(null);
  const select = tool === 'select';

  const startRect = (e: React.PointerEvent) => {
    if (tool !== 'link' && tool !== 'mark') return;
    const box = e.currentTarget.getBoundingClientRect(), ox = (e.clientX - box.left) / z, oy = (e.clientY - box.top) / z;
    startDrag(e, z, (dx, dy) => setDraw([Math.min(ox, ox + dx), Math.min(oy, oy + dy), Math.abs(dx), Math.abs(dy)]),
      (dx, dy) => { setDraw(null); if (Math.abs(dx) > 20 && Math.abs(dy) > 20) (tool === 'mark' ? onNewMark : onNewLink)([Math.min(ox, ox + dx), Math.min(oy, oy + dy), Math.abs(dx), Math.abs(dy)]); });
  };

  return (
    <div className="absolute inset-0" style={{ pointerEvents: tool === 'link' || tool === 'mark' ? 'auto' : 'none', cursor: tool === 'link' || tool === 'mark' ? 'crosshair' : undefined }} onPointerDown={startRect}>
      {(content.marks ?? []).map(m => (
        <div key={m.id} className="absolute" style={{ left: m.x, top: m.y, width: m.w, height: m.h, background: 'rgba(250,204,21,.18)', border: '3px solid rgba(234,179,8,.85)', borderRadius: 8, pointerEvents: select || tool === 'mark' ? 'auto' : 'none', cursor: 'pointer' }}
          onPointerDown={e => e.stopPropagation()} onClick={() => onEditMark(m)} title={m.label || 'Markierung bearbeiten'}>
          <span className="absolute -top-3 left-2 max-w-[90%] truncate rounded-md bg-yellow-400 text-black px-2 text-[22px] leading-8 font-medium">🔖 {m.label || '…'}</span>
        </div>))}
      {links.map(l => (
        <div key={l.id} className="absolute" style={{ left: l.rect[0], top: l.rect[1], width: l.rect[2], height: l.rect[3], background: 'rgba(59,130,246,.13)', borderBottom: '3px solid rgba(59,130,246,.8)', borderRadius: 4,
          pointerEvents: select ? 'auto' : 'none', cursor: select ? 'pointer' : undefined }}
          onPointerDown={e => { if (select) { e.stopPropagation(); } }} onClick={() => select && onOpenLink(l)}
          title={l.url ?? 'Zu Notiz springen'}>
          {select && <button className="absolute -top-4 -right-4 w-9 h-9 rounded-full bg-red-500 text-white text-sm pointer-events-auto" onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); onDeleteLink(l.id!); }} aria-label="Link entfernen">✕</button>}
        </div>))}

      {select && (content.images ?? []).map(im => {
        const l = live?.id === im.id ? live : null, w = im.w + (l?.dw ?? 0), h = (im.h / im.w) * w;
        return <div key={im.id} className={`absolute ${sel === im.id ? 'ring-4 ring-blue-500' : 'ring-2 ring-blue-400/50'}`} style={{ left: im.x + (l?.dx ?? 0), top: im.y + (l?.dy ?? 0), width: w, height: h, pointerEvents: 'auto', cursor: 'move', touchAction: 'none' }}
          onPointerDown={e => { setSel(im.id); startDrag(e, z, (dx, dy) => setLive({ id: im.id, dx, dy }), (dx, dy) => { setLive(null); if (dx || dy) onChange(c => ({ ...c, images: (c.images ?? []).map(i => i.id === im.id ? { ...i, x: i.x + dx, y: i.y + dy } : i) })); }); }}>
          {sel === im.id && <>
            <div className="absolute -right-5 -bottom-5 w-10 h-10 rounded-full bg-blue-500 border-4 border-white" style={{ cursor: 'nwse-resize', touchAction: 'none' }}
              onPointerDown={e => startDrag(e, z, dx => setLive({ id: im.id, dx: 0, dy: 0, dw: Math.max(60 - im.w, dx) }), dx => { setLive(null); onChange(c => ({ ...c, images: (c.images ?? []).map(i => i.id === im.id ? { ...i, w: Math.max(60, i.w + dx), h: (i.h / i.w) * Math.max(60, i.w + dx) } : i) })); })} />
            <button className="absolute -top-5 -right-5 w-10 h-10 rounded-full bg-red-500 text-white" onPointerDown={e => e.stopPropagation()}
              onClick={() => { setSel(null); onChange(c => ({ ...c, images: (c.images ?? []).filter(i => i.id !== im.id) })); }} aria-label="Bild löschen">🗑</button>
          </>}
        </div>;
      })}
      {draw && <div className="absolute border-2 border-blue-500 bg-blue-500/15" style={{ left: draw[0], top: draw[1], width: draw[2], height: draw[3] }} />}
    </div>
  );
}
