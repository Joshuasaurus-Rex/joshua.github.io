import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { folderPath } from '../../lib/folders';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const Mark = ({ text, terms }: { text: string; terms: string[] }) => {
  if (!terms.length) return <>{text}</>;
  const re = new RegExp(`(${terms.map(esc).join('|')})`, 'ig');
  return <>{text.split(re).map((p, i) => i % 2 ? <mark key={i} className="bg-[var(--accent)]/40 text-inherit rounded-sm">{p}</mark> : p)}</>;
};
const snippet = (text: string, terms: string[]) => {
  const low = text.toLowerCase(), hit = terms.map(t => low.indexOf(t)).filter(i => i >= 0).sort((a, b) => a - b)[0];
  if (hit == null) return '';
  const from = Math.max(0, hit - 50);
  return (from > 0 ? '…' : '') + text.slice(from, hit + 110).replace(/\s+/g, ' ') + (hit + 110 < text.length ? '…' : '');
};

export function SearchPalette({ onClose, onOpenDoc, onOpenFolder }: { onClose: () => void; onOpenDoc: (id: number, page?: number) => void; onOpenFolder: (id: number) => void }) {
  const docs = useLiveQuery(() => db.docs.toArray(), []) ?? [];
  const subjects = useLiveQuery(() => db.subjects.toArray(), []) ?? [];
  const teachers = useLiveQuery(() => db.teachers.toArray(), []) ?? [];
  const folders = useLiveQuery(() => db.folders.toArray(), []) ?? [];
  const [q, setQ] = useState(''); const [sel, setSel] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const terms = useMemo(() => q.toLowerCase().split(/\s+/).filter(Boolean), [q]);

  type Res = { kind: 'doc'; id: number; score: number; title: string; sub?: { name: string; color: string }; path: string; date: string; pdf: boolean; snip: string; tags: string[] }
    | { kind: 'folder'; id: number; score: number; title: string; path: string };
  const results = useMemo<Res[]>(() => {
    const out: Res[] = [];
    for (const d of docs) {
      const s = subjects.find(x => x.id === d.subjectId), t = teachers.find(x => x.id === d.teacherId), path = folderPath(folders, d.folderId);
      if (!terms.length) { out.push({ kind: 'doc', id: d.id!, score: d.updatedAt, title: d.title, sub: s, path, date: d.date, pdf: d.kind === 'pdf', snip: '', tags: d.tags }); continue; }
      const fields = { title: d.title.toLowerCase(), tags: d.tags.join(' ').toLowerCase(), meta: [s?.name, t?.name, path, d.status].join(' ').toLowerCase(), text: d.text.toLowerCase() };
      let score = 0, ok = true;
      for (const term of terms) {
        const sc = (fields.title.startsWith(term) ? 15 : fields.title.includes(term) ? 10 : 0) + (fields.tags.includes(term) ? 6 : 0) + (fields.meta.includes(term) ? 4 : 0) + (fields.text.includes(term) ? 1 : 0);
        if (!sc) { ok = false; break; } score += sc;
      }
      if (ok) out.push({ kind: 'doc', id: d.id!, score, title: d.title, sub: s, path, date: d.date, pdf: d.kind === 'pdf', snip: snippet(d.text, terms), tags: d.tags });
    }
    if (terms.length) for (const f of folders) { const p = folderPath(folders, f.id); if (terms.every(t => p.toLowerCase().includes(t))) out.push({ kind: 'folder', id: f.id!, score: 12, title: f.name, path: p }); }
    return out.sort((a, b) => b.score - a.score).slice(0, terms.length ? 40 : 8);
  }, [docs, subjects, teachers, folders, terms]);

  useEffect(() => setSel(0), [q]);
  useEffect(() => { (list.current?.children[sel] as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  const pick = (r?: Res) => r && (r.kind === 'doc' ? onOpenDoc(r.id) : onOpenFolder(r.id));
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel(i => Math.min(results.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(i => Math.max(0, i - 1)); }
    else if (e.key === 'Enter') pick(results[sel]);
    else if (e.key === 'Escape') onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-start justify-center p-3 pt-[8vh]" onClick={onClose}>
      <div className="w-full max-w-2xl rounded-2xl bg-[var(--bg)] border border-[var(--line)] shadow-2xl flex flex-col max-h-[80vh]" onClick={e => e.stopPropagation()} onKeyDown={key}>
        <div className="flex items-center gap-2 p-3 border-b border-[var(--line)]">
          <span className="text-lg">🔍</span>
          <input autoFocus className="flex-1 min-w-0 bg-transparent outline-none text-lg py-2" placeholder="Titel, Text, Tags, Fach, Lehrer, Ordner…" value={q} onChange={e => setQ(e.target.value)} />
          <button className="touch-target px-3 text-[var(--muted)]" onClick={onClose}>Esc</button>
        </div>
        <ul ref={list} className="overflow-y-auto p-1.5 flex flex-col gap-0.5">
          {!terms.length && <li className="px-3 py-1 text-xs uppercase tracking-wider text-[var(--muted)]">Zuletzt bearbeitet</li>}
          {results.map((r, i) => <li key={r.kind + r.id}>
            <button className={`w-full text-left rounded-xl px-3 py-2 ${i === sel ? 'bg-[var(--surface)] ring-1 ring-[var(--accent)]' : 'hover:bg-[var(--surface)]'}`} onMouseMove={() => setSel(i)} onClick={() => pick(r)}>
              {r.kind === 'folder'
                ? <div className="truncate">📁 <Mark text={r.path} terms={terms} /> <span className="text-xs text-[var(--muted)]">Ordner</span></div>
                : <>
                  <div className="flex items-center gap-2"><span className="truncate flex-1">{r.pdf ? '📄 ' : ''}<Mark text={r.title} terms={terms} /></span>
                    {r.sub && <span className="text-xs px-2 py-0.5 rounded-full text-black shrink-0" style={{ background: r.sub.color }}>{r.sub.name}</span>}</div>
                  {r.snip && <div className="text-sm text-[var(--muted)] line-clamp-2"><Mark text={r.snip} terms={terms} /></div>}
                  <div className="text-xs text-[var(--muted)] truncate">{[r.path && '📁 ' + r.path, r.date.split('-').reverse().join('.'), ...r.tags.map(t => '#' + t)].filter(Boolean).join('  ·  ')}</div>
                </>}
            </button></li>)}
          {!results.length && <li className="px-4 py-8 text-center text-[var(--muted)]">Nichts gefunden für „{q}“.<br /><span className="text-xs">Handschrift ist nicht durchsuchbar – nur Titel, Tags, getippter Text und PDF-Text.</span></li>}
        </ul>
        <div className="px-4 py-2 text-xs text-[var(--muted)] border-t border-[var(--line)] hidden md:block">↑↓ wählen · Enter öffnen · Esc schließen</div>
      </div>
    </div>
  );
}
