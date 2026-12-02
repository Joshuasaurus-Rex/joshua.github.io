import { useEffect, useState } from 'react';
import { exportBackup, importBackup, lastBackup } from './backup';
import { download } from '../pdf/export';
import { requestPersistence } from '../../db/db';

const mb = (n?: number) => (n == null ? '–' : (n / 1048576).toFixed(1) + ' MB');
const fmt = (t: number) => (t ? new Date(t).toLocaleString('de-DE') : 'noch nie');

export function BackupDialog({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const [pending, setPending] = useState<File | null>(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [est, setEst] = useState<{ usage?: number; quota?: number }>({});
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [last, setLast] = useState(lastBackup());

  useEffect(() => { navigator.storage?.estimate?.().then(setEst); navigator.storage?.persisted?.().then(setPersisted); }, []);

  const doExport = async () => {
    setBusy('Erstelle Sicherung…'); setMsg('');
    try { download(await exportBackup(), `schulapp-backup-${new Date().toISOString().slice(0, 10)}.zip`); setLast(lastBackup()); setMsg('✅ Sicherung heruntergeladen. Bewahre die Datei außerhalb des Browsers auf (z. B. Cloud).'); }
    catch (e) { setMsg('❌ ' + (e as Error).message); } finally { setBusy(''); }
  };
  const doImport = async (mode: 'merge' | 'replace') => {
    if (!pending) return;
    if (mode === 'replace' && !confirm('ALLE aktuellen Daten werden gelöscht und durch die Sicherung ersetzt. Fortfahren?')) return;
    setBusy('Stelle wieder her…'); setMsg('');
    try { const r = await importBackup(pending, mode); setMsg(`✅ ${r.docs} Dokument(e) wiederhergestellt.`); setPending(null); onImported(); }
    catch (e) { setMsg('❌ ' + (e as Error).message); } finally { setBusy(''); }
  };
  const b = 'touch-target px-4 rounded-xl bg-[var(--surface)] hover:brightness-125 disabled:opacity-50';
  const old = !last || Date.now() - last > 7 * 864e5;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 grid place-items-center p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-[var(--bg)] border border-[var(--line)] p-5 flex flex-col gap-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-center"><h2 className="text-lg font-semibold flex-1">💾 Backup</h2><button className="touch-target px-3" onClick={onClose}>✕</button></div>
        <p className="text-sm text-[var(--muted)]">Alle Daten liegen nur in diesem Browser. Sichere sie regelmäßig als ZIP (Notizen, PDFs, Scans, Vorlagen).</p>
        <div className={`rounded-xl p-3 text-sm ${old ? 'bg-amber-500/15 text-amber-500' : 'bg-[var(--surface)]'}`}>
          Letzte Sicherung: <b>{fmt(last)}</b>{old && ' – Zeit für ein neues Backup!'}</div>
        <button className={b} disabled={!!busy} onClick={doExport}>⬇ Backup herunterladen</button>
        <label className={`${b} grid place-items-center cursor-pointer`}>⬆ Backup wiederherstellen…
          <input type="file" accept=".zip,application/zip" hidden onChange={e => { setPending(e.target.files?.[0] ?? null); setMsg(''); e.target.value = ''; }} /></label>
        {pending && <div className="rounded-xl border border-[var(--line)] p-3 flex flex-col gap-2">
          <div className="text-sm truncate">Datei: <b>{pending.name}</b></div>
          <button className={b} disabled={!!busy} onClick={() => doImport('merge')}>Zu vorhandenen Daten hinzufügen</button>
          <button className={`${b} text-red-500`} disabled={!!busy} onClick={() => doImport('replace')}>Alles ersetzen (löscht aktuelle Daten)</button>
        </div>}
        {busy && <div className="text-sm">{busy}</div>}
        {msg && <div className="text-sm">{msg}</div>}
        <div className="text-xs text-[var(--muted)] flex flex-col gap-1 border-t border-[var(--line)] pt-3">
          <span>Speicher: {mb(est.usage)} von {mb(est.quota)}</span>
          <span>Dauerhafter Speicher: {persisted == null ? '–' : persisted ? 'aktiv ✅' : 'nicht aktiv'}
            {persisted === false && <button className="ml-2 underline" onClick={async () => setPersisted(!!(await requestPersistence()))}>anfordern</button>}</span>
        </div>
      </div>
    </div>
  );
}
