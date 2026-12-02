import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, requestPersistence } from './db/db';
import type { Doc, Stroke } from './db/schema';
import { Sidebar, type Filter } from './components/Sidebar';
import { InkCanvas } from './components/InkCanvas';
import { PaperBackground } from './components/PaperBackground';
import { useTheme } from './lib/theme';

export default function App() {
  const { mode, toggle } = useTheme();
  const [open, setOpen] = useState(true);
  const [filter, setFilter] = useState<Filter>({ q: '' });
  const [docId, setDocId] = useState<number | null>(null);
  const [tool, setTool] = useState<'pen' | 'highlighter' | 'eraser'>('pen');
  const [color, setColor] = useState('#7c9cff');
  const [paper, setPaper] = useState<Doc['paper']>('lined');

  useEffect(() => { requestPersistence(); }, []);

  const docs = useLiveQuery(async () => {
    const c = db.docs.orderBy('updatedAt').reverse();
    const all = await c.toArray();
    const q = filter.q.toLowerCase();
    return all.filter(d => (!filter.subjectId || d.subjectId === filter.subjectId) && (!filter.teacherId || d.teacherId === filter.teacherId)
      && (!filter.status || d.status === filter.status) && (!q || (d.title + d.tags.join(' ') + d.text).toLowerCase().includes(q)));
  }, [filter]) ?? [];

  const page = useLiveQuery(() => docId ? db.pages.where('[docId+index]').equals([docId, 0]).first() : undefined, [docId]);

  const newNote = async () => {
    const now = Date.now();
    const id = (await db.docs.add({ kind: 'note', title: 'Neue Notiz', folderId: null, tags: [], status: 'neu', date: new Date().toISOString().slice(0, 10), paper, text: '', pageCount: 1, createdAt: now, updatedAt: now })) as number;
    await db.pages.add({ docId: id, index: 0, strokes: [], textBoxes: [], shapes: [] });
    setDocId(id);
  };
  const commit = async (s: Stroke) => {
    if (!page) return;
    const strokes = s.points.length === 0 ? page.strokes.filter(x => x.id !== s.id) : [...page.strokes, s];
    await db.pages.update(page.id!, { strokes });
    await db.docs.update(docId!, { updatedAt: Date.now() });
  };

  return (
    <div className="h-full flex">
      {open && <Sidebar filter={filter} setFilter={setFilter} />}
      <main className="flex-1 flex flex-col min-w-0">
        <header className="flex items-center gap-2 p-2 border-b border-[var(--line)]">
          <button className="touch-target" onClick={() => setOpen(!open)} aria-label="Sidebar">☰</button>
          <button className="touch-target px-4 rounded-xl bg-[var(--accent)] text-black font-medium" onClick={newNote}>+ Notiz</button>
          <select className="touch-target bg-[var(--surface)] rounded-xl px-2" value={paper} onChange={e => setPaper(e.target.value as Doc['paper'])}>
            <option value="blank">Blanko</option><option value="lined">Liniert</option><option value="grid">Kariert</option><option value="cornell">Cornell</option>
          </select>
          {(['pen', 'highlighter', 'eraser'] as const).map(t =>
            <button key={t} className={`touch-target px-3 rounded-xl ${tool === t ? 'bg-[var(--surface)] ring-1 ring-[var(--accent)]' : ''}`} onClick={() => setTool(t)}>
              {{ pen: '✒️', highlighter: '🖍️', eraser: '🧽' }[t]}</button>)}
          <input type="color" className="touch-target" value={color} onChange={e => setColor(e.target.value)} />
          <span className="flex-1" />
          <button className="touch-target px-3" onClick={toggle}>{mode === 'dark' ? '☀️' : '🌙'}</button>
        </header>
        <div className="flex-1 flex min-h-0">
          <ul className="w-64 shrink-0 border-r border-[var(--line)] overflow-y-auto">
            {docs.map(d => <li key={d.id}><button onClick={() => setDocId(d.id!)} className={`w-full text-left p-3 touch-target ${d.id === docId ? 'bg-[var(--surface)]' : ''}`}>{d.title}<div className="text-xs text-[var(--muted)]">{d.date}</div></button></li>)}
            {!docs.length && <li className="p-4 text-[var(--muted)]">Noch keine Notizen.</li>}
          </ul>
          <div className="flex-1 overflow-auto p-4 bg-[var(--surface)]">
            {page && <div className="relative mx-auto bg-white shadow-xl" style={{ width: 'min(100%, 900px)', aspectRatio: '1240/1754' }}>
              <PaperBackground type={docs.find(d => d.id === docId)?.paper ?? 'blank'} />
              <InkCanvas strokes={page.strokes} onCommit={commit} tool={tool} color={color} size={tool === 'highlighter' ? 8 : 5} />
            </div>}
          </div>
        </div>
      </main>
    </div>
  );
}
