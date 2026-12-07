import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { Menu } from './Menu';
import { childrenOf, descendants, flatTree } from '../lib/folders';
import type { DocRole, LearnStatus } from '../db/schema';

export interface Filter { subjectId?: number; teacherId?: number; status?: LearnStatus; folderId?: number; role?: DocRole }
export type View = 'notes' | 'report' | 'marks';
const STATUS: LearnStatus[] = ['neu', 'lernen', 'wiederholen', 'sicher'];
const COLORS = ['#3b82f6', '#ef4444', '#22c55e', '#eab308', '#a855f7', '#f97316', '#14b8a6'];

interface Props { filter: Filter; setFilter: (f: Filter) => void; view: View; setView: (v: View) => void; onClose: () => void }

export function Sidebar({ filter, setFilter, view, setView, onClose }: Props) {
  const subjects = useLiveQuery(() => db.subjects.toArray(), []) ?? [];
  const teachers = useLiveQuery(() => db.teachers.toArray(), []) ?? [];
  const folders = useLiveQuery(() => db.folders.toArray(), []) ?? [];
  const docs = useLiveQuery(() => db.docs.toArray(), []) ?? [];
  const [adding, setAdding] = useState<'subject' | 'teacher' | null>(null);
  const [newFolder, setNewFolder] = useState<number | null | undefined>(undefined);   // undefined = aus, null = Wurzel, id = Unterordner
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [dropOn, setDropOn] = useState<number | null>(null);
  const activeFilters = [filter.teacherId, filter.status, filter.role].filter(x => x != null).length;
  const [filtersOpen, setFiltersOpen] = useState(false);

  const go = (v: View, f?: Partial<Filter>) => { setView(v); if (f) setFilter({ ...filter, ...f }); if (window.innerWidth < 1024) onClose(); };
  const add = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') return setAdding(null);
    const name = e.currentTarget.value.trim(); if (e.key !== 'Enter' || !name) return;
    adding === 'subject' ? db.subjects.add({ name, color: COLORS[subjects.length % COLORS.length] }) : db.teachers.add({ name });
    setAdding(null);
  };
  const addFolder = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') return setNewFolder(undefined);
    const name = e.currentTarget.value.trim(); if (e.key !== 'Enter' || !name) return;
    db.folders.add({ name, parentId: newFolder ?? null }); if (newFolder) setCollapsed(c => { const n = new Set(c); n.delete(newFolder); return n; }); setNewFolder(undefined);
  };
  const renameFolder = (id: number, cur: string) => { const n = prompt('Neuer Name:', cur)?.trim(); if (n) db.folders.update(id, { name: n }); };
  const delFolder = async (id: number, name: string) => {
    if (!confirm(`Ordner „${name}" löschen? Inhalt (Notizen, Unterordner) wandert eine Ebene nach oben.`)) return;
    const f = folders.find(x => x.id === id)!;
    await db.transaction('rw', db.folders, db.docs, async () => {
      await db.docs.where('folderId').equals(id).modify({ folderId: f.parentId });
      await db.folders.where('parentId').equals(id).modify({ parentId: f.parentId }); await db.folders.delete(id);
    });
    if (filter.folderId === id) setFilter({ ...filter, folderId: f.parentId ?? undefined });
  };
  const count = (id: number) => { const ids = new Set(descendants(folders, id)); return docs.filter(d => d.folderId != null && ids.has(d.folderId)).length; };
  const del = (kind: 'subject' | 'teacher', id: number) => { if (confirm('Eintrag löschen? (Notizen behalten ihre Inhalte)')) (kind === 'subject' ? db.subjects : db.teachers).delete(id); };
  const nav = (on: boolean) => `touch-target w-full text-left px-3 rounded-xl flex items-center gap-3 ${on ? 'bg-[var(--surface)] font-semibold' : 'hover:bg-[var(--surface)]'}`;
  const chip = (on: boolean) => `touch-target px-3 rounded-xl text-sm ${on ? 'bg-[var(--accent)] text-black' : 'bg-[var(--surface)]'}`;
  const input = (ph: string) => <input autoFocus className="touch-target w-full px-3 rounded-xl bg-[var(--surface)] outline-none text-sm" placeholder={ph} onKeyDown={add} onBlur={() => setAdding(null)} />;

  return (
    <aside className="w-64 shrink-0 border-r border-[var(--line)] bg-[var(--bg)] p-3 flex flex-col gap-5 overflow-y-auto h-full">
      <nav className="flex flex-col gap-1">
        <button className={nav(view === 'notes')} onClick={() => go('notes')}>📚 Notizen & PDFs</button>
        <button className={nav(view === 'marks')} onClick={() => go('marks')}>🔖 Markierungen</button>
        <button className={nav(view === 'report')} onClick={() => go('report')}>📝 Berichtsheft</button>
      </nav>

      <section className="flex flex-col gap-1.5">
        <div className="flex items-center px-1"><h3 className="text-xs uppercase tracking-wider text-[var(--muted)] flex-1">Hefter</h3>
          <button className="touch-target !min-h-8 !min-w-8 text-lg text-[var(--muted)]" onClick={() => setAdding('subject')} title="Fach hinzufügen">＋</button></div>
        <button className={nav(view === 'notes' && !filter.subjectId)} onClick={() => go('notes', { subjectId: undefined })}>Alle</button>
        {subjects.map(s => <div key={s.id} className="flex group">
          <button className={`touch-target pl-4 pr-3 flex-1 text-left rounded-r-2xl transition-transform ${filter.subjectId === s.id && view === 'notes' ? 'translate-x-1.5 font-semibold text-black' : 'bg-[var(--surface)] hover:brightness-125'}`}
            style={{ borderLeft: `10px solid ${s.color}`, background: filter.subjectId === s.id && view === 'notes' ? s.color : undefined }}
            onClick={() => go('notes', { subjectId: filter.subjectId === s.id ? undefined : s.id })}>{s.name}</button>
          <button className="px-2 opacity-0 group-hover:opacity-60 focus:opacity-60" onClick={() => del('subject', s.id!)} aria-label="Fach löschen">✕</button></div>)}
        {adding === 'subject' && input('Fachname, Enter')}
      </section>

      <section className="flex flex-col gap-1">
        <div className="flex items-center px-1"><h3 className="text-xs uppercase tracking-wider text-[var(--muted)] flex-1">Ordner</h3>
          <button className="touch-target !min-h-8 !min-w-8 text-lg text-[var(--muted)]" onClick={() => setNewFolder(null)} title="Ordner hinzufügen">＋</button></div>
        {flatTree(folders).filter(({ folder }) => { let p = folder.parentId; while (p) { if (collapsed.has(p)) return false; p = folders.find(x => x.id === p)?.parentId ?? null; } return true; }).map(({ folder: f, depth }) => {
          const kids = childrenOf(folders, f.id!).length > 0, on = filter.folderId === f.id && view === 'notes';
          return <div key={f.id}>
            <div className={`flex items-center rounded-xl group ${on ? 'bg-[var(--surface)] font-semibold' : 'hover:bg-[var(--surface)]'} ${dropOn === f.id ? 'ring-2 ring-[var(--accent)]' : ''}`} style={{ paddingLeft: depth * 14 }}
              onDragOver={e => { e.preventDefault(); setDropOn(f.id!); }} onDragLeave={() => setDropOn(null)}
              onDrop={e => { e.preventDefault(); setDropOn(null); const id = Number(e.dataTransfer.getData('text/docid')); if (id) db.docs.update(id, { folderId: f.id! }); }}>
              <button className="w-7 text-[var(--muted)] shrink-0" onClick={() => kids && setCollapsed(c => { const n = new Set(c); n.has(f.id!) ? n.delete(f.id!) : n.add(f.id!); return n; })}>{kids ? (collapsed.has(f.id!) ? '▸' : '▾') : ''}</button>
              <button className="touch-target flex-1 text-left truncate" onClick={() => go('notes', { folderId: on ? undefined : f.id })}>📁 {f.name} <span className="text-xs text-[var(--muted)]">{count(f.id!) || ''}</span></button>
              <Menu align="right" width="w-48" button="⋯" className="!min-h-9 !min-w-9 !px-2 opacity-60">{close => <>
                <button className="touch-target px-3 rounded-xl text-left hover:bg-[var(--surface)]" onClick={() => { close(); setNewFolder(f.id!); }}>📁 Unterordner</button>
                <button className="touch-target px-3 rounded-xl text-left hover:bg-[var(--surface)]" onClick={() => { close(); renameFolder(f.id!, f.name); }}>✏️ Umbenennen</button>
                <button className="touch-target px-3 rounded-xl text-left text-red-500 hover:bg-[var(--surface)]" onClick={() => { close(); delFolder(f.id!, f.name); }}>🗑 Löschen</button></>}</Menu>
            </div>
            {newFolder === f.id && <div style={{ paddingLeft: (depth + 1) * 14 + 8 }}><input autoFocus className="touch-target w-full px-3 rounded-xl bg-[var(--surface)] outline-none text-sm" placeholder="Name, Enter" onKeyDown={addFolder} onBlur={() => setNewFolder(undefined)} /></div>}
          </div>;
        })}
        {newFolder === null && <input autoFocus className="touch-target w-full px-3 rounded-xl bg-[var(--surface)] outline-none text-sm" placeholder="Ordnername, Enter" onKeyDown={addFolder} onBlur={() => setNewFolder(undefined)} />}
        {!folders.length && newFolder === undefined && <div className="text-xs text-[var(--muted)] px-2">Noch keine Ordner. Mit ＋ anlegen, Notizen per Ziehen hineinschieben.</div>}
      </section>

      <section className="flex flex-col gap-2">
        <button className="flex items-center px-1 text-left" onClick={() => setFiltersOpen(!filtersOpen)}>
          <h3 className="text-xs uppercase tracking-wider text-[var(--muted)] flex-1">Filter {activeFilters > 0 && <span className="ml-1 px-1.5 rounded-full bg-[var(--accent)] text-black">{activeFilters}</span>}</h3>
          <span className="text-[var(--muted)]">{filtersOpen ? '▾' : '▸'}</span></button>
        {filtersOpen && <>
          <div className="text-xs text-[var(--muted)] px-1">Blatt-Typ</div>
          <div className="flex flex-wrap gap-1.5">{([['arbeitsblatt', '📝 Arbeitsblätter'], ['loesung', '✅ Lösungen'], ['ausgefuellt', '✍ Bearbeitet']] as const).map(([r, l]) => <button key={r} className={chip(filter.role === r)} onClick={() => go('notes', { role: filter.role === r ? undefined : r })}>{l}</button>)}</div>
          <div className="text-xs text-[var(--muted)] px-1">Lernstatus</div>
          <div className="flex flex-wrap gap-1.5">{STATUS.map(s => <button key={s} className={chip(filter.status === s)} onClick={() => go('notes', { status: filter.status === s ? undefined : s })}>{s}</button>)}</div>
          <div className="flex items-center px-1 mt-1"><span className="text-xs text-[var(--muted)] flex-1">Lehrer</span>
            <button className="text-[var(--muted)] px-2" onClick={() => setAdding('teacher')} title="Lehrer hinzufügen">＋</button></div>
          <div className="flex flex-wrap gap-1.5">{teachers.map(t => <span key={t.id} className="group relative">
            <button className={chip(filter.teacherId === t.id)} onClick={() => go('notes', { teacherId: filter.teacherId === t.id ? undefined : t.id })}>{t.name}</button>
            <button className="absolute -top-1 -right-1 w-5 h-5 text-xs rounded-full bg-[var(--bg)] border border-[var(--line)] hidden group-hover:block" onClick={() => del('teacher', t.id!)} aria-label="Lehrer löschen">✕</button></span>)}</div>
          {adding === 'teacher' && input('Name, Enter')}
          {activeFilters > 0 && <button className="text-sm underline text-[var(--muted)] self-start px-1" onClick={() => setFilter({ ...filter, teacherId: undefined, status: undefined, role: undefined })}>Filter zurücksetzen</button>}
        </>}
      </section>
      <button className="lg:hidden touch-target mt-auto text-[var(--muted)]" onClick={onClose}>Schließen</button>
    </aside>
  );
}
