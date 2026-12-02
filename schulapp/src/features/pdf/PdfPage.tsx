import { useEffect, useRef, useState } from 'react';
import { loadPdf } from './pdfjs';

/** Rendert eine PDF-Seite lazy (nur wenn sichtbar) und scharf passend zum Zoom. */
export function PdfPage({ blobId, pageNumber, w, h, scale }: { blobId: number; pageNumber: number; w: number; h: number; scale: number }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [q, setQ] = useState(scale);

  useEffect(() => { const t = setTimeout(() => setQ(scale), 200); return () => clearTimeout(t); }, [scale]); // erst nach Zoom-Ende neu rendern
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: '800px' });
    io.observe(wrap.current!); return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let task: { cancel: () => void } | undefined, dead = false;
    (async () => {
      const pdf = await loadPdf(blobId); const page = await pdf.getPage(pageNumber);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: Math.min((w / base.width) * q, 4) });
      const off = document.createElement('canvas'); off.width = Math.floor(vp.width); off.height = Math.floor(vp.height);
      const t = page.render({ canvas: off, canvasContext: off.getContext('2d')!, viewport: vp }); task = t;
      await t.promise; if (dead) return;
      const c = canvas.current!; c.width = off.width; c.height = off.height; c.getContext('2d')!.drawImage(off, 0, 0); // ohne Flackern austauschen
    })().catch(() => {});
    return () => { dead = true; task?.cancel(); };
  }, [visible, q, blobId, pageNumber, w]);

  return <div ref={wrap} className="absolute inset-0 bg-white" style={{ aspectRatio: `${w}/${h}` }}><canvas ref={canvas} className="w-full h-full" /></div>;
}
