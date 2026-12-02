import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { LearnStatus } from '../db/schema';

export interface Filter { subjectId?: number; teacherId?: number; status?: LearnStatus; q: string }
const STATUS: LearnStatus[] = ['neu', 'lernen', 'wiederholen', 'sicher'];

export function Sidebar({ filter, setFilter }: { filter: Filter; setFilter: (f: Filter) => void }) {
  const subjects = useLiveQuery(() => db.subjects.toArray(), []) ?? [];
  const teachers = useLiveQuery(() => db.teachers.toArray(), []) ?? [];
  const chip = (active: boolean) => `touch-target px-4 rounded-xl text-left ${active ? 'bg-[var(--accent)] text-black' : 'bg-[var(--surface)]'}`;
  return (
    <aside className="w-72 shrink-0 border-r border-[var(--line)] p-3 flex flex-col gap-4 overflow-y-auto">
      <input className="touch-target px-4 rounded-xl bg-[var(--surface)] outline-none" placeholder="Suchen…"
        value={filter.q} onChange={e => setFilter({ ...filter, q: e.target.value })} />
      <Group title="Fach">{subjects.map(s => <button key={s.id} className={chip(filter.subjectId === s.id)}
        onClick={() => setFilter({ ...filter, subjectId: filter.subjectId === s.id ? undefined : s.id })}>{s.name}</button>)}</Group>
      <Group title="Lehrer">{teachers.map(t => <button key={t.id} className={chip(filter.teacherId === t.id)}
        onClick={() => setFilter({ ...filter, teacherId: filter.teacherId === t.id ? undefined : t.id })}>{t.name}</button>)}</Group>
      <Group title="Lernstatus">{STATUS.map(s => <button key={s} className={chip(filter.status === s)}
        onClick={() => setFilter({ ...filter, status: filter.status === s ? undefined : s })}>{s}</button>)}</Group>
    </aside>
  );
}
const Group = ({ title, children }: { title: string; children: React.ReactNode }) =>
  <section className="flex flex-col gap-2"><h3 className="text-xs uppercase tracking-wider text-[var(--muted)]">{title}</h3>{children}</section>;
