import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { download } from '../pdf/export';
import { Menu } from '../../components/Menu';
import { loadMarks, markImage, toCsv, toJson, toText, toZip, type MarkRow } from './export';

function Thumb({ r }: { r: MarkRow }) {
  const [src, setSrc] = useState('');
  useEffect(() => { let off = false; markImage(r, 900).then(s => !off && setSrc(s)).catch(() => {}); return () => { off = true; }; }, [r.key, r.doc.updatedAt, r.mark.x, r.mark.y, r.mark.w, r.mark.h]);
  return src ? <img src={src} alt="" className="max-h-40 max-w-full rounded-lg bg-white object-contain" /> : <div className="h-20 w-40 rounded-lg bg-[var(--surface)] animate-pulse" />;
}

/** Übersicht aller Markierungen: schnell öffnen, filtern, auswählen und für die Lern-App exportieren. */
export function MarksView({ subjectId, onOpen }: { subjectId?: number; onOpen: (docId: number, page: number) => void }) {
  const all = useLiveQuery(loadMarks, []) ?? [];
  const [q, setQ] = useState(''), [sel, setSel] = useState<Set<string>>(new Set()), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const rows = useMemo(() => all.filter(r => (!subjectId || r.doc.subjectId === subjectId) && (!q.trim() || `${r.mark.label} ${r.mark.note ?? ''} ${r.doc.title}`.toLowerCase().includes(q.trim().toLowerCase()))), [all, subjectId, q]);
  const chosen = rows.filter(r => sel.has(r.key)), target = chosen.length ? chosen : rows;
  const toggle = (k: string) => setSel(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const del = async (r: MarkRow) => { if (!confirm('Markierung löschen?')) return; const p = await db.pages.get(r.page.id!); if (p) await db.pages.update(p.id!, { marks: (p.marks ?? []).filter(m => m.id !== r.mark.id) }); };
  const run = async (fn: () => Promise<void>) => { setBusy(true); setMsg(''); try { await fn(); } catch (e) { setMsg('Fehlgeschlagen: ' + (e as Error).message); } finally { setBusy(false); } };
  const stamp = new Date().toISOString().slice(0, 10), what = chosen.length ? `${chosen.length} ausgewählte` : `alle ${rows.length}`;

  return (
    <div className="flex-1 min-w-0 overflow-y-auto p-4 md:p-6">
      <div className="max-w-4xl mx-auto flex flex-col gap-4">
        <div className="flex items-center gap-2 flex-wrap">
          <h1 className="text-2xl font-semibold flex-1">🔖 Markierungen <span className="text-base font-normal text-[var(--muted)]">({rows.length})</span></h1>
          <input className="touch-target bg-[var(--surface)] rounded-xl px-3 outline-none w-48" placeholder="Suchen…" value={q} onChange={e => setQ(e.target.value)} />
          <Menu align="right" width="w-72" className="bg-[var(--accent)] !text-black hover:!bg-[var(--accent)]" button={<span className="font-medium">{busy ? '…' : '⬆ Exportieren'}</span>}>
            {close => <>
              <div className="px-3 py-1 text-xs text-[var(--muted)]">Für {what} Markierung(en)</div>
              <button className="w-full text-left touch-target px-3 rounded-xl hover:bg-[var(--surface)]" disabled={!target.length} onClick={() => { close(); run(async () => { await navigator.clipboard.writeText(toText(target)); setMsg('📋 Text kopiert.'); }); }}>📋 Text kopieren</button>
              <button className="w-full text-left touch-target px-3 rounded-xl hover:bg-[var(--surface)]" disabled={!target.length} onClick={() => { close(); download(new Blob([toCsv(target)], { type: 'text/csv;charset=utf-8' }), `markierungen-${stamp}.csv`); }}>⬇ CSV (Excel, Anki, Quizlet)</button>
              <button className="w-full text-left touch-target px-3 rounded-xl hover:bg-[var(--surface)]" disabled={!target.length} onClick={() => { close(); run(async () => download(new Blob([await toJson(target)], { type: 'application/json' }), `markierungen-${stamp}.json`)); }}>⬇ JSON (mit Bildern)</button>
              <button className="w-full text-left touch-target px-3 rounded-xl hover:bg-[var(--surface)]" disabled={!target.length} onClick={() => { close(); run(async () => download(await toZip(target), `markierungen-${stamp}.zip`)); }}>⬇ ZIP (Bilder + CSV + Text)</button>
            </>}
          </Menu>
        </div>
        {msg && <div className="text-sm text-[var(--muted)]">{msg}</div>}
        {sel.size > 0 && <div className="text-sm flex items-center gap-3"><span>{sel.size} ausgewählt</span><button className="underline" onClick={() => setSel(new Set())}>Auswahl aufheben</button></div>}
        {!rows.length && <div className="p-6 rounded-2xl border border-dashed border-[var(--line)] text-[var(--muted)]">Noch keine Markierungen. Öffne ein Blatt, wähle in der Werkzeugleiste das Lesezeichen-Symbol, ziehe einen Rahmen um die Stelle und gib einen Titel ein.</div>}
        {rows.map(r => (
          <div key={r.key} className={`rounded-2xl p-3 flex gap-3 items-start ${sel.has(r.key) ? 'bg-[var(--accent)]/15 ring-1 ring-[var(--accent)]' : 'bg-[var(--surface)]'}`}>
            <input type="checkbox" className="w-6 h-6 mt-1 shrink-0" checked={sel.has(r.key)} onChange={() => toggle(r.key)} aria-label="Auswählen" />
            <div className="flex-1 min-w-0 flex flex-col gap-2">
              <div className="font-medium break-words">{r.mark.label || <span className="text-[var(--muted)]">(ohne Titel)</span>}</div>
              {r.mark.note && <div className="text-sm break-words">{r.mark.note}</div>}
              <Thumb r={r} />
              <div className="text-xs text-[var(--muted)]">{[r.subject, r.doc.title, `Seite ${r.page.index + 1}`].filter(Boolean).join(' · ')}</div>
            </div>
            <div className="flex flex-col gap-1 shrink-0">
              <button className="touch-target px-3 rounded-xl bg-[var(--accent)] text-black font-medium" onClick={() => onOpen(r.doc.id!, r.page.index)}>Öffnen</button>
              <button className="touch-target px-3 rounded-xl bg-[var(--bg)] text-red-500" onClick={() => del(r)} aria-label="Löschen">🗑</button>
            </div>
          </div>))}
      </div>
    </div>
  );
}
