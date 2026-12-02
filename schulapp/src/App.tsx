import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, requestPersistence } from './db/db';
import { Sidebar, type Filter } from './components/Sidebar';
import { importPdf } from './features/pdf/pdfjs';
import { Editor } from './features/notes/Editor';
import { useTheme } from './lib/theme';

export default function App() {
  const { mode, toggle } = useTheme();
  const [open, setOpen] = useState(() => window.innerWidth >= 1024);   // Desktop: Sidebar offen, Tablet: eingeklappt
  const [filter, setFilter] = useState<Filter>({ q: '' });
  const [docId, setDocId] = useState<number | null>(null);
  useEffect(() => { requestPersistence(); }, []);

  const docs = useLiveQuery(async () => {
    const all = await db.docs.orderBy('updatedAt').reverse().toArray();
    const q = filter.q.toLowerCase();
    return all.filter(d => (!filter.subjectId || d.subjectId === filter.subjectId) && (!filter.teacherId || d.teacherId === filter.teacherId)
      && (!filter.status || d.status === filter.status) && (!q || (d.title + ' ' + d.tags.join(' ') + ' ' + d.text).toLowerCase().includes(q)));
  }, [filter]) ?? [];
  const subjects = useLiveQuery(() => db.subjects.toArray(), []) ?? [];

  const newNote = async () => {
    const now = Date.now();
    const id = (await db.docs.add({ kind: 'note', title: 'Neue Notiz', folderId: null, subjectId: filter.subjectId, teacherId: filter.teacherId, tags: [], status: 'neu',
      date: new Date().toISOString().slice(0, 10), paper: 'lined', text: '', pageCount: 1, createdAt: now, updatedAt: now })) as number;
    await db.pages.add({ docId: id, index: 0, strokes: [], textBoxes: [], shapes: [] });
    setDocId(id);
  };

  const [busy, setBusy] = useState(false);
  const onPdfs = async (files: FileList | File[]) => {
    const pdfs = [...files].filter(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)); if (!pdfs.length) return;
    setBusy(true);
    try { let last = 0; for (const f of pdfs) last = await importPdf(f, { subjectId: filter.subjectId, teacherId: filter.teacherId }); setDocId(last); }
    catch (e) { alert('PDF konnte nicht importiert werden: ' + (e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="h-full flex relative" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); onPdfs(e.dataTransfer.files); }}>
      {open && <>
        <div className="fixed inset-0 bg-black/50 z-20 lg:hidden" onClick={() => setOpen(false)} />
        <div className="fixed lg:static inset-y-0 left-0 z-30 lg:z-auto"><Sidebar filter={filter} setFilter={setFilter} onClose={() => setOpen(false)} /></div>
      </>}
      <main className="flex-1 flex flex-col min-w-0">
        <header className="flex items-center gap-2 p-2 border-b border-[var(--line)]">
          <button className="touch-target text-xl" onClick={() => setOpen(!open)} aria-label="Sidebar">☰</button>
          <button className="touch-target px-5 rounded-xl bg-[var(--accent)] text-black font-medium" onClick={newNote}>+ Notiz</button>
          <label className="touch-target px-4 rounded-xl bg-[var(--surface)] grid place-items-center cursor-pointer">{busy ? 'Importiere…' : '📄 PDF'}
            <input type="file" accept="application/pdf,.pdf" multiple hidden onChange={e => { onPdfs(e.target.files!); e.target.value = ''; }} /></label>
          <span className="flex-1" />
          <button className="touch-target px-3 text-xl" onClick={toggle} aria-label="Dark/Light">{mode === 'dark' ? '☀️' : '🌙'}</button>
        </header>
        <div className="flex-1 flex min-h-0">
          <ul className={`${docId && 'hidden md:block'} w-full md:w-64 xl:w-72 shrink-0 border-r border-[var(--line)] overflow-y-auto`}>
            {docs.map(d => {
              const s = subjects.find(x => x.id === d.subjectId);
              return <li key={d.id}><button onClick={() => setDocId(d.id!)} className={`w-full text-left p-3 touch-target hover:bg-[var(--surface)] ${d.id === docId ? 'bg-[var(--surface)]' : ''}`}>
                <div className="truncate">{d.kind === 'pdf' ? '📄 ' : ''}{d.title}</div>
                <div className="text-xs text-[var(--muted)] flex gap-2 items-center">{s && <><i className="w-2 h-2 rounded-full" style={{ background: s.color }} />{s.name}</>}<span>{d.date}</span><span>{d.pageCount} S.</span></div>
              </button></li>;
            })}
            {!docs.length && <li className="p-4 text-[var(--muted)]">Keine Notizen. Mit „+ Notiz“ starten.</li>}
          </ul>
          {docId
            ? <div className="flex-1 flex flex-col min-w-0"><button className="md:hidden touch-target text-left px-3 border-b border-[var(--line)]" onClick={() => setDocId(null)}>← Liste</button><Editor key={docId} docId={docId} onClose={() => setDocId(null)} /></div>
            : <div className="hidden md:grid flex-1 place-items-center text-[var(--muted)]">Notiz auswählen oder neu anlegen</div>}
        </div>
      </main>
    </div>
  );
}
