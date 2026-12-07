import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, requestPersistence } from './db/db';
import type { Paper } from './db/schema';
import { MarksView } from './features/marks/MarksView';
import { Sidebar, type Filter, type View } from './components/Sidebar';
import { Menu, MenuItem } from './components/Menu';
import { Editor } from './features/notes/Editor';
import { ReportView } from './features/report/ReportView';
import { SearchPalette } from './features/search/SearchPalette';
import { deleteDocs } from './lib/docs';
import { SyncDialog } from './features/sync/SyncDialog';
import { setCfg } from './features/sync/cloud';
import { startAutoSync, useSync } from './features/sync/engine';
import { BackupDialog } from './features/backup/BackupDialog';
import { lastBackup } from './features/backup/backup';
import { importPdf } from './features/pdf/pdfjs';
import { descendants, folderPath } from './lib/folders';
import { useTheme } from './lib/theme';
import { useSettings } from './lib/settings';

const Scanner = lazy(() => import('./features/scan/Scanner'));

export default function App() {
  const { mode, toggle } = useTheme();
  const { hefter, toggleHefter } = useSettings();
  const [open, setOpen] = useState(() => window.innerWidth >= 1024);   // Desktop: Sidebar offen, Tablet: eingeklappt
  const [view, setView] = useState<View>('notes');
  const [focusRaw, setFocusRaw] = useState(() => localStorage.getItem('focus') === '1');
  const toggleFocus = () => setFocusRaw(v => { localStorage.setItem('focus', v ? '0' : '1'); return !v; });
  const [filter, setFilter] = useState<Filter>({});
  const [docId, setDocId] = useState<number | null>(null);
  const [targetPage, setTargetPage] = useState<number | null>(null);
  const openDoc = (id: number, page?: number) => { setView('notes'); setDocId(id); setTargetPage(page ?? null); };
  const [scan, setScan] = useState(false);
  const [backup, setBackup] = useState(false);
  const [syncOpen, setSyncOpen] = useState(() => {
    const m = location.hash.match(/^#sync=(.+)$/);
    if (!m) return false;
    try { const c = JSON.parse(decodeURIComponent(escape(atob(m[1])))); if (c.url && c.key) setCfg(c); } catch { /* ungültiger Link */ }
    history.replaceState(null, '', location.pathname + location.search);
    return true;
  });
  const sync = useSync();
  useEffect(() => startAutoSync(), []);
  const [search, setSearch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState<Set<number> | null>(null);   // Auswahlmodus (null = aus)
  const delSel = async (ids: number[]) => {
    if (!ids.length || !confirm(ids.length === 1 ? 'Dieses Blatt endgültig löschen?' : `${ids.length} Blätter endgültig löschen?`)) return;
    try { await deleteDocs(ids); } catch (e) { alert('Löschen fehlgeschlagen: ' + (e as Error).message); return; }
    if (docId && ids.includes(docId)) setDocId(null); setSel(null);
  };
  const pdfInput = useRef<HTMLInputElement>(null);
  useEffect(() => { requestPersistence(); }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearch(true); } };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, []);

  const focus = focusRaw && !!docId && view === 'notes';

  const docs = useLiveQuery(async () => {
    const all = await db.docs.orderBy('updatedAt').reverse().toArray();
    const ids = filter.folderId ? new Set(descendants(await db.folders.toArray(), filter.folderId)) : null;
    return all.filter(d => (!filter.subjectId || d.subjectId === filter.subjectId) && (!filter.teacherId || d.teacherId === filter.teacherId)
      && (!filter.status || d.status === filter.status) && (!filter.role || d.role === filter.role) && (!ids || (d.folderId != null && ids.has(d.folderId))));
  }, [filter]) ?? [];
  const folders = useLiveQuery(() => db.folders.toArray(), []) ?? [];
  const subjects = useLiveQuery(() => db.subjects.toArray(), []) ?? [];
  const activeSubject = subjects.find(x => x.id === filter.subjectId);
  const docCount = useLiveQuery(() => db.docs.count(), []) ?? 0;
  const backupDue = docCount > 0 && Date.now() - lastBackup() > 7 * 864e5;

  const newNote = async (paper: Paper = 'lined') => {
    const now = Date.now();
    const id = (await db.docs.add({ kind: 'note', title: 'Neue Notiz', folderId: filter.folderId ?? null, subjectId: filter.subjectId, teacherId: filter.teacherId, tags: [], status: 'neu',
      date: new Date().toISOString().slice(0, 10), paper, text: '', pageCount: 1, createdAt: now, updatedAt: now })) as number;
    await db.pages.add({ docId: id, index: 0, strokes: [], textBoxes: [], shapes: [], paper });
    setView('notes'); setDocId(id);
  };
  const onPdfs = async (files: FileList | File[]) => {
    const pdfs = [...files].filter(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)); if (!pdfs.length) return;
    setBusy(true);
    try { let last = 0; for (const f of pdfs) last = await importPdf(f, { subjectId: filter.subjectId, teacherId: filter.teacherId, folderId: filter.folderId }); setView('notes'); setDocId(last); }
    catch (e) { alert('PDF konnte nicht importiert werden: ' + (e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="h-full flex flex-col" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); onPdfs(e.dataTransfer.files); }}>
      <header className={`${focus ? 'hidden ' : ''}flex items-center gap-2 px-2 h-14 shrink-0 border-b border-[var(--line)]`}>
        <button className="touch-target text-xl" onClick={() => setOpen(!open)} aria-label="Menü">☰</button>
        <button className="touch-target flex-1 max-w-xl px-4 rounded-xl bg-[var(--surface)] text-left text-[var(--muted)] flex items-center gap-2" onClick={() => setSearch(true)}>🔍 <span className="flex-1 truncate">Alles durchsuchen…</span><kbd className="hidden md:inline text-xs border border-[var(--line)] rounded px-1.5">Strg K</kbd></button>
        <span className="flex-1" />
        <Menu align="right" width="w-60" button={<span className="font-medium">{busy ? 'Importiere…' : '＋ Neu'}</span>} className="bg-[var(--accent)] !text-black hover:!bg-[var(--accent)] hover:brightness-110">
          {close => <>
            <MenuItem onClick={() => { close(); newNote('lined'); }}>✏️ Neue Notiz (liniert)</MenuItem>
            <MenuItem onClick={() => { close(); newNote('grid'); }}>▦ Neue Notiz (kariert)</MenuItem>
            <MenuItem onClick={() => { close(); newNote('blank'); }}>▢ Neue Notiz (blanko)</MenuItem>
            <MenuItem onClick={() => { close(); pdfInput.current?.click(); }}>📄 PDF importieren</MenuItem>
            <MenuItem onClick={() => { close(); setScan(true); }}>📷 Dokument scannen</MenuItem>
          </>}
        </Menu>
        <button className="touch-target px-2 relative" onClick={() => setSyncOpen(true)} title={`Cloud-Sync: ${sync.status === 'off' ? 'nicht eingerichtet' : sync.status}${sync.error ? ' – ' + sync.error : ''}`}>
          <span className={sync.status === 'off' ? 'opacity-40' : ''}>{sync.status === 'syncing' ? <span className="inline-block animate-spin">⟳</span> : '☁'}</span>
          {sync.status !== 'off' && sync.status !== 'syncing' && <i className={`absolute bottom-2 right-1 w-2.5 h-2.5 rounded-full ${sync.status === 'ok' ? 'bg-green-500' : sync.status === 'error' ? 'bg-red-500' : 'bg-amber-500'}`} />}</button>
        <Menu align="right" width="w-64" button="⋯" title="Mehr" badge={backupDue} className="text-xl">
          {close => <>
            <MenuItem onClick={() => { close(); setSyncOpen(true); }}>☁ Cloud-Sync</MenuItem>
            <MenuItem onClick={() => { close(); setBackup(true); }}>💾 Backup{backupDue && <span className="text-amber-500 text-xs">fällig</span>}</MenuItem>
            <MenuItem onClick={() => { toggle(); close(); }}>{mode === 'dark' ? '☀️ Helles Design' : '🌙 Dunkles Design'}</MenuItem>
            <MenuItem onClick={() => { toggleHefter(); close(); }}>📒 Hefter-Look: {hefter ? 'an' : 'aus'}</MenuItem>
          </>}
        </Menu>
        <input ref={pdfInput} type="file" accept="application/pdf,.pdf" multiple hidden onChange={e => { onPdfs(e.target.files!); e.target.value = ''; }} />
      </header>

      <div className="flex-1 flex min-h-0 relative">
        {open && !focus && <>
          <div className="fixed inset-0 bg-black/50 z-20 lg:hidden" onClick={() => setOpen(false)} />
          <div className="fixed lg:static top-14 bottom-0 left-0 z-30 lg:z-auto"><Sidebar filter={filter} setFilter={setFilter} view={view} setView={setView} onClose={() => setOpen(false)} /></div>
        </>}

        {view === 'report' ? <ReportView /> : view === 'marks' ? <MarksView subjectId={filter.subjectId} onOpen={openDoc} /> : <>
          <div className={`${focus ? '!hidden ' : ''}${docId && 'hidden md:flex'} w-full md:w-64 xl:w-72 shrink-0 border-r border-[var(--line)] flex-col min-h-0 flex`}>
            <div className="px-4 py-2.5 text-sm font-semibold flex items-center gap-1" style={{ background: activeSubject?.color ?? 'var(--surface)', color: activeSubject ? '#000' : 'var(--muted)' }}>
              <span className="flex-1 min-w-0 truncate">{[activeSubject && `Hefter · ${activeSubject.name}`, filter.folderId && `📁 ${folderPath(folders, filter.folderId)}`].filter(Boolean).join('  ·  ') || 'Alle Blätter'} <span className="font-normal opacity-70">({docs.length})</span></span>
              <button className="px-2 font-normal text-sm underline opacity-80" onClick={() => setSel(sel ? null : new Set())}>{sel ? 'Fertig' : '☑ Auswählen'}</button></div>
            <ul className="flex-1 overflow-y-auto">
              {docs.map(d => {
                const s = subjects.find(x => x.id === d.subjectId);
                return <li key={d.id} className="flex items-stretch group"><button draggable onDragStart={e => e.dataTransfer.setData('text/docid', String(d.id))} onClick={() => sel ? setSel(n => { const x = new Set(n); x.has(d.id!) ? x.delete(d.id!) : x.add(d.id!); return x; }) : setDocId(d.id!)} className={`flex-1 min-w-0 text-left px-3 py-2.5 hover:bg-[var(--surface)] ${d.id === docId && !sel ? 'bg-[var(--surface)]' : ''} ${sel?.has(d.id!) ? 'bg-[var(--accent)]/20' : ''}`} style={{ borderLeft: `6px solid ${s?.color ?? 'transparent'}` }}>
                  <div className="truncate">{sel && <span className="mr-2">{sel.has(d.id!) ? '☑' : '☐'}</span>}{d.kind === 'pdf' ? '📄 ' : ''}{d.title}</div>
                  {d.role && <div className="mt-0.5"><span className={`text-[11px] px-1.5 py-0.5 rounded-md ${d.role === 'loesung' ? 'bg-green-500/20 text-green-500' : d.role === 'ausgefuellt' ? 'bg-amber-500/20 text-amber-500' : 'bg-blue-500/20 text-blue-400'}`}>{d.role === 'loesung' ? '✅ Lösung' : d.role === 'ausgefuellt' ? '✍ Bearbeitet' : '📝 Arbeitsblatt'}</span></div>}
                  <div className="text-xs text-[var(--muted)] truncate">{[s?.name, d.folderId ? '📁 ' + (folders.find(f => f.id === d.folderId)?.name ?? '') : '', d.date.split('-').reverse().join('.'), `${d.pageCount} S.`].filter(Boolean).join(' · ')}</div>
                </button>
                  {!sel && <Menu align="right" width="w-44" button="⋯" title="Blatt-Aktionen" className="!min-h-full !min-w-9 !px-2 opacity-50 group-hover:opacity-100 rounded-none">
                    {close => <button className="touch-target px-3 rounded-xl text-left text-red-500 hover:bg-[var(--surface)]" onClick={() => { close(); delSel([d.id!]); }}>🗑 Löschen</button>}</Menu>}
                </li>;
              })}
              {!docs.length && <li className="p-4 text-[var(--muted)] text-sm">Hier ist noch nichts. Starte mit <b>＋ Neu</b> oben rechts.</li>}
            </ul>
            {sel && <div className="p-2 border-t border-[var(--line)] flex gap-2 items-center bg-[var(--bg)]">
              <button className="touch-target px-3 rounded-xl bg-[var(--surface)] text-sm" onClick={() => setSel(new Set(sel.size === docs.length ? [] : docs.map(d => d.id!)))}>{sel.size === docs.length ? 'Keine' : 'Alle'}</button>
              <button className="touch-target flex-1 rounded-xl bg-red-600 text-white disabled:opacity-40" disabled={!sel.size} onClick={() => delSel([...sel])}>🗑 {sel.size} löschen</button></div>}
          </div>
          {docId
            ? <div className="flex-1 flex flex-col min-w-0"><button className={`${focus ? 'hidden ' : ''}md:hidden touch-target text-left px-3 border-b border-[var(--line)]`} onClick={() => setDocId(null)}>← Liste</button><Editor key={`${docId}-${targetPage ?? 0}`} focus={focus} onFocus={toggleFocus} docId={docId} targetPage={targetPage} onOpenDoc={openDoc} onClose={() => setDocId(null)} /></div>
            : <div className="hidden md:grid flex-1 place-items-center text-[var(--muted)]">Blatt auswählen oder mit ＋ Neu anlegen</div>}
        </>}
      </div>

      {search && <SearchPalette onClose={() => setSearch(false)} onOpenDoc={(id, page) => { setSearch(false); openDoc(id, page); }} onOpenFolder={id => { setSearch(false); setView('notes'); setFilter({ folderId: id }); setDocId(null); }} />}
      {syncOpen && <SyncDialog onClose={() => setSyncOpen(false)} />}
      {backup && <BackupDialog onClose={() => setBackup(false)} onImported={() => setDocId(null)} />}
      {scan && <Suspense fallback={null}><Scanner onClose={() => setScan(false)} onDone={async f => { setView('notes'); setDocId(await importPdf(f, { subjectId: filter.subjectId, teacherId: filter.teacherId, folderId: filter.folderId })); }} /></Suspense>}
    </div>
  );
}
