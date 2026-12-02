import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, requestPersistence } from './db/db';
import { Sidebar, type Filter, type View } from './components/Sidebar';
import { Menu, MenuItem } from './components/Menu';
import { Editor } from './features/notes/Editor';
import { ReportView } from './features/report/ReportView';
import { BackupDialog } from './features/backup/BackupDialog';
import { lastBackup } from './features/backup/backup';
import { importPdf } from './features/pdf/pdfjs';
import { useTheme } from './lib/theme';
import { useSettings } from './lib/settings';

const Scanner = lazy(() => import('./features/scan/Scanner'));

export default function App() {
  const { mode, toggle } = useTheme();
  const { hefter, toggleHefter } = useSettings();
  const [open, setOpen] = useState(() => window.innerWidth >= 1024);   // Desktop: Sidebar offen, Tablet: eingeklappt
  const [view, setView] = useState<View>('notes');
  const [filter, setFilter] = useState<Filter>({ q: '' });
  const [docId, setDocId] = useState<number | null>(null);
  const [scan, setScan] = useState(false);
  const [backup, setBackup] = useState(false);
  const [busy, setBusy] = useState(false);
  const pdfInput = useRef<HTMLInputElement>(null);
  useEffect(() => { requestPersistence(); }, []);

  const docs = useLiveQuery(async () => {
    const all = await db.docs.orderBy('updatedAt').reverse().toArray();
    const q = filter.q.toLowerCase();
    return all.filter(d => (!filter.subjectId || d.subjectId === filter.subjectId) && (!filter.teacherId || d.teacherId === filter.teacherId)
      && (!filter.status || d.status === filter.status) && (!q || (d.title + ' ' + d.tags.join(' ') + ' ' + d.text).toLowerCase().includes(q)));
  }, [filter]) ?? [];
  const subjects = useLiveQuery(() => db.subjects.toArray(), []) ?? [];
  const activeSubject = subjects.find(x => x.id === filter.subjectId);
  const docCount = useLiveQuery(() => db.docs.count(), []) ?? 0;
  const backupDue = docCount > 0 && Date.now() - lastBackup() > 7 * 864e5;

  const newNote = async () => {
    const now = Date.now();
    const id = (await db.docs.add({ kind: 'note', title: 'Neue Notiz', folderId: null, subjectId: filter.subjectId, teacherId: filter.teacherId, tags: [], status: 'neu',
      date: new Date().toISOString().slice(0, 10), paper: 'lined', text: '', pageCount: 1, createdAt: now, updatedAt: now })) as number;
    await db.pages.add({ docId: id, index: 0, strokes: [], textBoxes: [], shapes: [] });
    setView('notes'); setDocId(id);
  };
  const onPdfs = async (files: FileList | File[]) => {
    const pdfs = [...files].filter(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)); if (!pdfs.length) return;
    setBusy(true);
    try { let last = 0; for (const f of pdfs) last = await importPdf(f, { subjectId: filter.subjectId, teacherId: filter.teacherId }); setView('notes'); setDocId(last); }
    catch (e) { alert('PDF konnte nicht importiert werden: ' + (e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="h-full flex flex-col" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); onPdfs(e.dataTransfer.files); }}>
      <header className="flex items-center gap-2 px-2 h-14 shrink-0 border-b border-[var(--line)]">
        <button className="touch-target text-xl" onClick={() => setOpen(!open)} aria-label="Menü">☰</button>
        <input className="touch-target flex-1 max-w-xl px-4 rounded-xl bg-[var(--surface)] outline-none" placeholder="🔍 Titel, Tags, Text durchsuchen…" value={filter.q}
          onChange={e => { setFilter({ ...filter, q: e.target.value }); if (view !== 'notes') setView('notes'); }} />
        <span className="flex-1" />
        <Menu align="right" width="w-60" button={<span className="font-medium">{busy ? 'Importiere…' : '＋ Neu'}</span>} className="bg-[var(--accent)] !text-black hover:!bg-[var(--accent)] hover:brightness-110">
          {close => <>
            <MenuItem onClick={() => { close(); newNote(); }}>✏️ Neue Notiz</MenuItem>
            <MenuItem onClick={() => { close(); pdfInput.current?.click(); }}>📄 PDF importieren</MenuItem>
            <MenuItem onClick={() => { close(); setScan(true); }}>📷 Dokument scannen</MenuItem>
          </>}
        </Menu>
        <Menu align="right" width="w-64" button="⋯" title="Mehr" badge={backupDue} className="text-xl">
          {close => <>
            <MenuItem onClick={() => { close(); setBackup(true); }}>💾 Backup{backupDue && <span className="text-amber-500 text-xs">fällig</span>}</MenuItem>
            <MenuItem onClick={() => { toggle(); close(); }}>{mode === 'dark' ? '☀️ Helles Design' : '🌙 Dunkles Design'}</MenuItem>
            <MenuItem onClick={() => { toggleHefter(); close(); }}>📒 Hefter-Look: {hefter ? 'an' : 'aus'}</MenuItem>
          </>}
        </Menu>
        <input ref={pdfInput} type="file" accept="application/pdf,.pdf" multiple hidden onChange={e => { onPdfs(e.target.files!); e.target.value = ''; }} />
      </header>

      <div className="flex-1 flex min-h-0 relative">
        {open && <>
          <div className="fixed inset-0 bg-black/50 z-20 lg:hidden" onClick={() => setOpen(false)} />
          <div className="fixed lg:static top-14 bottom-0 left-0 z-30 lg:z-auto"><Sidebar filter={filter} setFilter={setFilter} view={view} setView={setView} onClose={() => setOpen(false)} /></div>
        </>}

        {view === 'report' ? <ReportView /> : <>
          <div className={`${docId && 'hidden md:flex'} w-full md:w-64 xl:w-72 shrink-0 border-r border-[var(--line)] flex-col min-h-0 flex`}>
            <div className="px-4 py-2.5 text-sm font-semibold" style={{ background: activeSubject?.color ?? 'var(--surface)', color: activeSubject ? '#000' : 'var(--muted)' }}>
              {activeSubject ? `Hefter · ${activeSubject.name}` : 'Alle Blätter'} <span className="font-normal opacity-70">({docs.length})</span></div>
            <ul className="flex-1 overflow-y-auto">
              {docs.map(d => {
                const s = subjects.find(x => x.id === d.subjectId);
                return <li key={d.id}><button onClick={() => setDocId(d.id!)} className={`w-full text-left px-3 py-2.5 hover:bg-[var(--surface)] ${d.id === docId ? 'bg-[var(--surface)]' : ''}`} style={{ borderLeft: `6px solid ${s?.color ?? 'transparent'}` }}>
                  <div className="truncate">{d.kind === 'pdf' ? '📄 ' : ''}{d.title}</div>
                  <div className="text-xs text-[var(--muted)] truncate">{[s?.name, d.date.split('-').reverse().join('.'), `${d.pageCount} S.`].filter(Boolean).join(' · ')}</div>
                </button></li>;
              })}
              {!docs.length && <li className="p-4 text-[var(--muted)] text-sm">Hier ist noch nichts. Starte mit <b>＋ Neu</b> oben rechts.</li>}
            </ul>
          </div>
          {docId
            ? <div className="flex-1 flex flex-col min-w-0"><button className="md:hidden touch-target text-left px-3 border-b border-[var(--line)]" onClick={() => setDocId(null)}>← Liste</button><Editor key={docId} docId={docId} onClose={() => setDocId(null)} /></div>
            : <div className="hidden md:grid flex-1 place-items-center text-[var(--muted)]">Blatt auswählen oder mit ＋ Neu anlegen</div>}
        </>}
      </div>

      {backup && <BackupDialog onClose={() => setBackup(false)} onImported={() => setDocId(null)} />}
      {scan && <Suspense fallback={null}><Scanner onClose={() => setScan(false)} onDone={async f => { setView('notes'); setDocId(await importPdf(f, { subjectId: filter.subjectId, teacherId: filter.teacherId })); }} /></Suspense>}
    </div>
  );
}
