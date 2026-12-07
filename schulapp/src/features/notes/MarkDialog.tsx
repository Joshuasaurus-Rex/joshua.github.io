import { useState } from 'react';
import type { Mark } from '../../db/schema';

/** Markierung beschriften: Titel/Frage und optional Antwort/Notiz (wird beim Export mitgegeben). */
export function MarkDialog({ mark, isNew, onSave, onDelete, onClose }: { mark: Mark; isNew: boolean; onSave: (m: Mark) => void; onDelete: () => void; onClose: () => void }) {
  const [label, setLabel] = useState(mark.label), [note, setNote] = useState(mark.note ?? '');
  const save = () => onSave({ ...mark, label: label.trim(), note: note.trim() || undefined });
  return (
    <div className="fixed inset-0 z-50 bg-black/60 grid place-items-center p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-[var(--bg)] border border-[var(--line)] p-4 flex flex-col gap-3" onClick={e => e.stopPropagation()}>
        <div className="flex items-center"><h2 className="font-semibold flex-1">🔖 {isNew ? 'Markierung' : 'Markierung bearbeiten'}</h2><button className="touch-target px-3" onClick={onClose}>✕</button></div>
        <label className="flex flex-col gap-1 text-sm"><span className="text-[var(--muted)]">Titel / Frage / Begriff</span>
          <input autoFocus className="touch-target bg-[var(--surface)] rounded-xl px-3 outline-none" value={label} onChange={e => setLabel(e.target.value)} onKeyDown={e => e.key === 'Enter' && save()} placeholder="z. B. Dreisatz – Formel" /></label>
        <label className="flex flex-col gap-1 text-sm"><span className="text-[var(--muted)]">Antwort / Notiz (optional)</span>
          <textarea className="bg-[var(--surface)] rounded-xl px-3 py-2 outline-none min-h-20" value={note} onChange={e => setNote(e.target.value)} placeholder="Der markierte Ausschnitt wird als Bild mitgespeichert." /></label>
        <div className="flex gap-2">
          {!isNew && <button className="touch-target px-4 rounded-xl bg-[var(--surface)] text-red-500" onClick={onDelete}>🗑 Löschen</button>}
          <span className="flex-1" />
          <button className="touch-target px-5 rounded-xl bg-[var(--accent)] text-black font-medium" onClick={save}>Speichern</button>
        </div>
      </div>
    </div>
  );
}
