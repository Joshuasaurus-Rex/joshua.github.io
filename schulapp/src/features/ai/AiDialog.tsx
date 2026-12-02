import { useEffect, useRef, useState } from 'react';
import type { Doc, Page, PageContent } from '../../db/schema';
import { renderPageJpeg } from './render';
import { askGemini, DEFAULT_MODEL, getAi, MODES, setAi, type Mode } from './gemini';

const inp = 'touch-target w-full px-3 rounded-xl bg-[var(--surface)] outline-none';
const btn = 'touch-target px-4 rounded-xl bg-[var(--surface)] hover:brightness-125 disabled:opacity-50';
const LABEL: Record<Mode, string> = { check: '✔ Ergebnisse prüfen', solution: '🧮 Lösungsweg zeigen', feedback: '✍ Feedback zum Text', explain: '📖 Erklären / Zusammenfassen' };

export function AiDialog({ doc, page, content, onClose }: { doc: Doc; page: Page; content: PageContent; onClose: () => void }) {
  const [cfg, setCfg] = useState(getAi());
  const [setup, setSetup] = useState(!cfg.key);
  const [mode, setMode] = useState<Mode>('check');
  const [extra, setExtra] = useState('');
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState(''); const [err, setErr] = useState('');
  const ac = useRef<AbortController | null>(null);
  useEffect(() => () => ac.current?.abort(), []);

  const run = async () => {
    setBusy(true); setErr(''); setAnswer(''); ac.current = new AbortController();
    try {
      const img = await renderPageJpeg(doc, page, content);
      const prompt = MODES[mode] + (extra.trim() ? `\n\nZusätzliche Frage/Hinweis von mir: ${extra.trim()}` : '') + `\n\nFach: ${doc.title}.`;
      setAnswer(await askGemini(img, prompt, ac.current.signal));
    } catch (e) { if ((e as Error).name !== 'AbortError') setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 grid place-items-center p-4" onClick={onClose}>
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[var(--bg)] border border-[var(--line)] p-5 flex flex-col gap-3" onClick={e => e.stopPropagation()}>
        <div className="flex items-center"><h2 className="text-lg font-semibold flex-1">🤖 KI-Prüfung · Seite {page.index + 1}</h2><button className="touch-target px-3" onClick={onClose}>✕</button></div>

        {setup ? <div className="flex flex-col gap-2 text-sm">
          <p className="text-[var(--muted)]">Einmalig einen kostenlosen Gemini-Key holen: <b>aistudio.google.com</b> → „Get API key“ → Key kopieren und hier einfügen. Der Key bleibt nur auf diesem Gerät (wird nicht synchronisiert), dafür trägst du ihn auf jedem Gerät einmal ein.</p>
          <input className={inp} type="password" placeholder="Gemini API-Key (AIza…)" value={cfg.key} onChange={e => setCfg({ ...cfg, key: e.target.value })} autoComplete="off" />
          <input className={inp} placeholder={`Modell (Standard: ${DEFAULT_MODEL})`} value={cfg.model === DEFAULT_MODEL ? '' : cfg.model} onChange={e => setCfg({ ...cfg, model: e.target.value })} />
          <div className="flex gap-2"><button className={`${btn} bg-[var(--accent)] !text-black`} disabled={cfg.key.trim().length < 20} onClick={() => { setAi(cfg.key, cfg.model); setCfg(getAi()); setSetup(false); }}>Speichern</button>
            {getAi().key && <button className={btn} onClick={() => { setCfg(getAi()); setSetup(false); }}>Abbrechen</button>}</div>
        </div> : <>
          <div className="flex flex-wrap gap-2">{(Object.keys(MODES) as Mode[]).map(m => <button key={m} className={`${btn} text-sm ${mode === m ? 'ring-2 ring-[var(--accent)]' : ''}`} onClick={() => setMode(m)}>{LABEL[m]}</button>)}</div>
          <input className={inp} placeholder="Optional: eigene Frage, z. B. „Nur Aufgabe 3 prüfen“" value={extra} onChange={e => setExtra(e.target.value)} onKeyDown={e => e.key === 'Enter' && !busy && run()} />
          <div className="flex gap-2 items-center">
            <button className={`${btn} bg-[var(--accent)] !text-black`} disabled={busy} onClick={run}>{busy ? 'Prüfe…' : '🤖 Prüfen'}</button>
            {busy && <button className={btn} onClick={() => ac.current?.abort()}>Abbrechen</button>}
            <span className="flex-1" /><button className="text-sm underline text-[var(--muted)]" onClick={() => setSetup(true)}>Einstellungen</button>
          </div>
          <p className="text-xs text-[var(--muted)]">Die Seite wird als Bild an Google Gemini gesendet. Die KI kann sich irren, besonders bei Handschrift und Rechnungen – wichtige Ergebnisse selbst gegenprüfen.</p>
        </>}

        {err && <div className="text-sm text-red-500 whitespace-pre-wrap">❌ {err}</div>}
        {answer && <div className="text-sm whitespace-pre-wrap rounded-xl bg-[var(--surface)] p-3 select-text">{answer}</div>}
        {answer && <button className={`${btn} self-start text-sm`} onClick={() => navigator.clipboard.writeText(answer)}>📋 Antwort kopieren</button>}
      </div>
    </div>
  );
}
