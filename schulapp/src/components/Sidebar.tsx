import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { LearnStatus } from '../db/schema';

export interface Filter { subjectId?: number; teacherId?: number; status?: LearnStatus; q: string }
const STATUS: LearnStatus[] = ['neu', 'lernen', 'wiederholen', 'sicher'];
const COLORS = ['#3b82f6', '#ef4444', '#22c55e', '#eab308', '#a855f7', '#f97316', '#14b8a6'];

export function Sidebar({ filter, setFilter, onClose }: { filter: Filter; setFilter: (f: Filter) => void; onClose: () => void }) {
  const subjects = useLiveQuery(() => db.subjects.toArray(), []) ?? [];
  const teachers = useLiveQuery(() => db.teachers.toArray(), []) ?? [];
  const chip = (active: boolean) => `touch-target px-4 rounded-xl text-left flex items-center gap-2 hover:brightness-110 ${active ? 'bg-[var(--accent)] text-black' : 'bg-[var(--surface)]'}`;
  const toggle = <K extends 'subjectId' | 'teacherId' | 'status'>(k: K, v: Filter[K]) => setFilter({ ...filter, [k]: filter[k] === v ? undefined : v });
  const add = (kind: 'subject' | 'teacher') => (e: React.KeyboardEvent<HTMLInputElement>) => {
    const name = e.currentTarget.value.trim(); if (e.key !== 'Enter' || !name) return;
    kind === 'subject' ? db.subjects.add({ name, color: COLORS[subjects.length % COLORS.length] }) : db.teachers.add({ name });
    e.currentTarget.value = '';
  };
  const del = (kind: 'subject' | 'teacher', id: number) => {
    if (confirm('Eintrag löschen? (Notizen behalten ihre Inhalte)')) (kind === 'subject' ? db.subjects : db.teachers).delete(id);
  };
  return (
    <aside className="w-72 shrink-0 border-r border-[var(--line)] bg-[var(--bg)] p-3 flex flex-col gap-4 overflow-y-auto h-full">
      <div className="flex items-center gap-2">
        <input className="touch-target flex-1 min-w-0 px-4 rounded-xl bg-[var(--surface)] outline-none" placeholder="Suchen…" value={filter.q} onChange={e => setFilter({ ...filter, q: e.target.value })} />
        <button className="touch-target lg:hidden" onClick={onClose} aria-label="Schließen">✕</button>
      </div>
      <Group title="Register / Fächer">
        {subjects.map(s => <div key={s.id} className="flex group">
          <button className={`touch-target pl-4 pr-3 flex-1 text-left rounded-r-2xl transition-transform hover:brightness-110 ${filter.subjectId === s.id ? 'translate-x-2 font-semibold text-black' : 'bg-[var(--surface)]'}`}
            style={{ borderLeft: `10px solid ${s.color}`, background: filter.subjectId === s.id ? s.color : undefined }} onClick={() => toggle('subjectId', s.id)}>{s.name}</button>
          <button className="px-2 opacity-0 group-hover:opacity-60" onClick={() => del('subject', s.id!)}>✕</button></div>)}
        <input className="touch-target px-4 rounded-xl bg-transparent border border-dashed border-[var(--line)] outline-none" placeholder="+ Fach (Enter)" onKeyDown={add('subject')} />
      </Group>
      <Group title="Lehrer">
        {teachers.map(t => <div key={t.id} className="flex group">
          <button className={`${chip(filter.teacherId === t.id)} flex-1`} onClick={() => toggle('teacherId', t.id)}>{t.name}</button>
          <button className="px-2 opacity-0 group-hover:opacity-60" onClick={() => del('teacher', t.id!)}>✕</button></div>)}
        <input className="touch-target px-4 rounded-xl bg-transparent border border-dashed border-[var(--line)] outline-none" placeholder="+ Lehrer (Enter)" onKeyDown={add('teacher')} />
      </Group>
      <Group title="Lernstatus">{STATUS.map(s => <button key={s} className={chip(filter.status === s)} onClick={() => toggle('status', s)}>{s}</button>)}</Group>
    </aside>
  );
}
const Group = ({ title, children }: { title: string; children: React.ReactNode }) =>
  <section className="flex flex-col gap-2"><h3 className="text-xs uppercase tracking-wider text-[var(--muted)]">{title}</h3>{children}</section>;
