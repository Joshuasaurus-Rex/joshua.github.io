import { useEffect, useRef, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import { applyFilter, detectCorners, fromBlob, insetQuad, limit, rotate90, toJpeg, warp, type Filter, type Pt, type Quad } from './imaging';

interface Pg { id: string; src: HTMLCanvasElement; quad: Quad; filter: Filter }
const FILTERS: [Filter, string][] = [['original', 'Original'], ['doc', 'Dokument'], ['gray', 'Grau'], ['bw', 'S/W']];
const btn = 'touch-target px-4 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-40';

export default function Scanner({ onClose, onDone }: { onClose: () => void; onDone: (file: File) => Promise<void> }) {
  const [pages, setPages] = useState<Pg[]>([]);
  const [idx, setIdx] = useState(0);
  const [view, setView] = useState<'cam' | 'crop' | 'preview'>('cam');
  const [camErr, setCamErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState(() => `Scan ${new Date().toLocaleDateString('de-DE')} ${new Date().toTimeString().slice(0, 5)}`);
  const video = useRef<HTMLVideoElement>(null);
  const page = pages[idx];

  const addCanvas = (src: HTMLCanvasElement) => {
    setPages(p => { setIdx(p.length); return [...p, { id: crypto.randomUUID(), src, quad: detectCorners(src), filter: 'doc' }]; });
    setView('crop');
  };
  const addFiles = async (files: FileList | null) => { for (const f of [...(files ?? [])]) addCanvas(await fromBlob(f)); };
  const patch = (u: Partial<Pg>) => setPages(p => p.map((x, i) => i === idx ? { ...x, ...u } : x));

  // Live-Kamera
  useEffect(() => {
    if (view !== 'cam') return;
    let stream: MediaStream | undefined, dead = false; setCamErr('');
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } }, audio: false })
      .then(s => { if (dead) return s.getTracks().forEach(t => t.stop()); stream = s; if (video.current) { video.current.srcObject = s; video.current.play(); } })
      .catch(e => setCamErr(e?.name === 'NotAllowedError' ? 'Kamerazugriff wurde nicht erlaubt.' : 'Keine Kamera verfügbar.'));
    return () => { dead = true; stream?.getTracks().forEach(t => t.stop()); };
  }, [view]);
  const shoot = () => { const v = video.current; if (v?.videoWidth) addCanvas(limit(v, v.videoWidth, v.videoHeight)); };

  const finish = async () => {
    setBusy(true);
    try {
      const pdf = await PDFDocument.create();
      for (const p of pages) {
        const jpg = await pdf.embedJpg(await (await toJpeg(applyFilter(warp(p.src, p.quad, 2200), p.filter))).arrayBuffer());
        const w = 595.28; pdf.addPage([w, (w * jpg.height) / jpg.width]).drawImage(jpg, { x: 0, y: 0, width: w, height: (w * jpg.height) / jpg.width });
      }
      await onDone(new File([(await pdf.save()) as BlobPart], `${title || 'Scan'}.pdf`, { type: 'application/pdf' }));
      onClose();
    } catch (e) { alert('Scan konnte nicht gespeichert werden: ' + (e as Error).message); setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black text-white flex flex-col">
      <div className="flex items-center gap-2 p-2 border-b border-white/10">
        <button className={btn} onClick={onClose}>✕</button>
        <input className="touch-target flex-1 min-w-0 px-3 rounded-xl bg-white/10 outline-none" value={title} onChange={e => setTitle(e.target.value)} aria-label="Titel" />
        {pages.length > 0 && <button className="touch-target px-5 rounded-xl bg-[var(--accent)] text-black font-medium disabled:opacity-50" disabled={busy} onClick={finish}>
          {busy ? 'Speichere…' : `Fertig (${pages.length})`}</button>}
      </div>

      <div className="flex-1 min-h-0 relative">
        {view === 'cam' && <>
          <video ref={video} playsInline muted className="absolute inset-0 w-full h-full object-contain" />
          {camErr && <div className="absolute inset-0 grid place-items-center text-center p-6 text-white/70">{camErr}<br />Nutze „Foto aufnehmen" oder „Aus Galerie".</div>}
        </>}
        {view === 'crop' && page && <Crop key={page.id} page={page} onQuad={quad => patch({ quad })} />}
        {view === 'preview' && page && <Preview page={page} />}
      </div>

      {view !== 'cam' && page && <div className="flex flex-wrap items-center gap-2 p-2 border-t border-white/10">
        <button className={btn} onClick={() => setView(view === 'crop' ? 'preview' : 'crop')}>{view === 'crop' ? '👁 Vorschau' : '✂ Zuschneiden'}</button>
        {FILTERS.map(([f, l]) => <button key={f} className={`${btn} ${page.filter === f ? 'ring-2 ring-[var(--accent)]' : ''}`} onClick={() => { patch({ filter: f }); setView('preview'); }}>{l}</button>)}
        <button className={btn} onClick={() => { const s = rotate90(page.src); patch({ src: s, quad: detectCorners(s) }); }} title="90° drehen">⟳</button>
        <button className={btn} onClick={() => patch({ quad: detectCorners(page.src) })}>Auto</button>
        <button className={btn} onClick={() => patch({ quad: insetQuad(page.src, 0) })}>Ganzes Bild</button>
        <span className="flex-1" />
        <button className={btn} onClick={() => { setPages(p => p.filter((_, i) => i !== idx)); setIdx(Math.max(0, idx - 1)); if (pages.length === 1) setView('cam'); }}>🗑</button>
      </div>}

      <div className="flex items-center gap-2 p-2 border-t border-white/10 overflow-x-auto">
        {pages.map((p, i) => <button key={p.id} onClick={() => { setIdx(i); setView('crop'); }} className={`shrink-0 w-14 h-18 rounded overflow-hidden border-2 ${i === idx && view !== 'cam' ? 'border-[var(--accent)]' : 'border-transparent'}`}>
          <Thumb c={p.src} /></button>)}
        <span className="flex-1" />
        {view === 'cam'
          ? <button className="w-16 h-16 rounded-full bg-white border-4 border-white/40 shrink-0 disabled:opacity-40" onClick={shoot} disabled={!!camErr} aria-label="Auslösen" />
          : <button className={btn} onClick={() => setView('cam')}>＋ Seite</button>}
        <label className={`${btn} grid place-items-center cursor-pointer`}>📷 Foto aufnehmen
          <input type="file" accept="image/*" capture="environment" hidden onChange={e => { addFiles(e.target.files); e.target.value = ''; }} /></label>
        <label className={`${btn} grid place-items-center cursor-pointer`}>🖼 Aus Galerie
          <input type="file" accept="image/*" multiple hidden onChange={e => { addFiles(e.target.files); e.target.value = ''; }} /></label>
      </div>
    </div>
  );
}

function Thumb({ c }: { c: HTMLCanvasElement }) {
  const r = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const t = r.current!, k = 80 / c.width; t.width = 80; t.height = Math.round(c.height * k); t.getContext('2d')!.drawImage(c, 0, 0, t.width, t.height); }, [c]);
  return <canvas ref={r} className="w-full h-full object-cover" />;
}

/** Originalfoto mit 4 verschiebbaren Eckpunkten. */
function Crop({ page, onQuad }: { page: Pg; onQuad: (q: Quad) => void }) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), svg = useRef<SVGSVGElement>(null);
  const [s, setS] = useState(0.3);
  const { src, quad } = page, W = src.width, H = src.height;
  useEffect(() => { cv.current!.getContext('2d')!.drawImage(src, 0, 0); }, [src]);
  useEffect(() => {
    const el = box.current!, ro = new ResizeObserver(() => setS(Math.min((el.clientWidth - 16) / W, (el.clientHeight - 16) / H)));
    ro.observe(el); return () => ro.disconnect();
  }, [W, H]);
  const toImg = (e: React.PointerEvent): Pt => {
    const r = svg.current!.getBoundingClientRect();
    return { x: Math.min(W, Math.max(0, ((e.clientX - r.left) / r.width) * W)), y: Math.min(H, Math.max(0, ((e.clientY - r.top) / r.height) * H)) };
  };
  const drag = useRef(-1);
  const R = 26 / s;
  return (
    <div ref={box} className="absolute inset-0 grid place-items-center">
      <div className="relative" style={{ width: W * s, height: H * s }}>
        <canvas ref={cv} width={W} height={H} className="absolute inset-0 w-full h-full" />
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 w-full h-full" style={{ touchAction: 'none' }}
          onPointerMove={e => { if (drag.current >= 0) { const q = [...quad] as Quad; q[drag.current] = toImg(e); onQuad(q); } }}
          onPointerUp={() => (drag.current = -1)} onPointerCancel={() => (drag.current = -1)}>
          <polygon points={quad.map(p => `${p.x},${p.y}`).join(' ')} fill="rgba(124,156,255,.18)" stroke="#7c9cff" strokeWidth={3 / s} />
          {quad.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={R} fill="rgba(124,156,255,.35)" stroke="#fff" strokeWidth={2 / s}
            onPointerDown={e => { drag.current = i; (e.target as Element).setPointerCapture(e.pointerId); }} />)}
        </svg>
      </div>
    </div>
  );
}

function Preview({ page }: { page: Pg }) {
  const r = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const t = setTimeout(() => { const o = applyFilter(warp(page.src, page.quad, 1400), page.filter), c = r.current; if (!c) return; c.width = o.width; c.height = o.height; c.getContext('2d')!.drawImage(o, 0, 0); }, 30);
    return () => clearTimeout(t);
  }, [page.src, page.quad, page.filter]);
  return <div className="absolute inset-0 grid place-items-center p-2"><canvas ref={r} className="max-w-full max-h-full shadow-xl" /></div>;
}
