import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';

export function LinkDialog({ fromDocId, fromPage, rect, onClose }: { fromDocId: number; fromPage: number; rect: [number, number, number, number]; onClose: () => void }) {
  const docs = useLiveQuery(() => db.docs.orderBy('updatedAt').reverse().toArray(), []) ?? [];
  const [mode, setMode] = useState<'doc' | 'url'>('doc');
  const [q, setQ] = useState(''); const [url, setUrl] = useState('https://'); const [target, setTarget] = useState<number | null>(null); const [page, setPage] = useState(1);
  const list = docs.filter(d => d.title.toLowerCase().includes(q.toLowerCase()));
  const tdoc = docs.find(d => d.id === target);
  const save = async () => {
    if (mode === 'url') { const u = /^[a-z]+:/i.test(url) ? url : 'https://' + url; await db.links.add({ fromDocId, fromPage, rect, url: u }); }
    else if (target) await db.links.add({ fromDocId, fromPage, rect, toDocId: target, toPage: tdoc && tdoc.pageCount > 1 ? page : undefined });
    onClose();
  };
  const tab = (on: boolean) => `touch-target px-4 rounded-xl ${on ? 'bg-[var(--accent)] text-black' : 'bg-[var(--surface)]'}`;
  return (
    <div className="fixed inset-0 z-50 bg-black/60 grid place-items-center p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-[var(--bg)] border border-[var(--line)] p-5 flex flex-col gap-3" onClick={e => e.stopPropagation()}>
        <h2 className="text-lg font-semibold">🔗 Link erstellen</h2>
        <div className="flex gap-2"><button className={tab(mode === 'doc')} onClick={() => setMode('doc')}>Notiz / PDF</button><button className={tab(mode === 'url')} onClick={() => setMode('url')}>Webseite</button></div>
        {mode === 'url'
          ? <input autoFocus className="touch-target px-3 rounded-xl bg-[var(--surface)] outline-none" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…" />
          : <>
            <input autoFocus className="touch-target px-3 rounded-xl bg-[var(--surface)] outline-none" value={q} onChange={e => setQ(e.target.value)} placeholder="Ziel suchen…" />
            <ul className="max-h-60 overflow-y-auto flex flex-col gap-0.5">{list.map(d => <li key={d.id}><button onClick={() => { setTarget(d.id!); setPage(1); }} className={`w-full text-left touch-target px-3 rounded-xl hover:bg-[var(--surface)] ${target === d.id ? 'bg-[var(--surface)] ring-1 ring-[var(--accent)]' : ''}`}>{d.kind === 'pdf' ? '📄 ' : ''}{d.title}{d.id === fromDocId && <span className="text-xs text-[var(--muted)]"> (diese Notiz)</span>}</button></li>)}
              {!list.length && <li className="p-3 text-[var(--muted)] text-sm">Nichts gefunden.</li>}</ul>
            {tdoc && tdoc.pageCount > 1 && <label className="flex items-center gap-3 text-sm">Seite <input type="number" min={1} max={tdoc.pageCount} value={page} onChange={e => setPage(Math.max(1, Math.min(tdoc.pageCount, +e.target.value || 1)))} className="touch-target w-24 px-3 rounded-xl bg-[var(--surface)]" /> von {tdoc.pageCount}</label>}
          </>}
        <div className="flex gap-2 justify-end"><button className="touch-target px-4 rounded-xl bg-[var(--surface)]" onClick={onClose}>Abbrechen</button>
          <button className="touch-target px-5 rounded-xl bg-[var(--accent)] text-black font-medium disabled:opacity-40" disabled={mode === 'doc' ? !target : url.length < 4} onClick={save}>Link setzen</button></div>
      </div>
    </div>
  );
}
