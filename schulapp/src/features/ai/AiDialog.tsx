import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import type { Doc, Page, PageContent } from '../../db/schema';
import { buildPlan, buildPrompt, getOpenWeb, loadPrefs, savePrefs, sendToGeminiApp, setOpenWeb } from './share';
import { askGemini, DEFAULT_MODEL, getAi, listModels, MODES, KINDS, setAi, type Kind, type Mode } from './gemini';

const inp = 'touch-target w-full px-3 rounded-xl bg-[var(--surface)] outline-none';
const btn = 'touch-target px-4 rounded-xl bg-[var(--surface)] hover:brightness-125 disabled:opacity-50';
const LABEL: Record<Mode, string> = { check: '✔ Ergebnisse prüfen', solution: '🧮 Lösungsweg zeigen', feedback: '✍ Feedback zum Text', explain: '📖 Erklären / Zusammenfassen' };

export function AiDialog({ doc, page, content, autoRun, onClose }: { doc: Doc; page: Page; content: PageContent; autoRun?: boolean; onClose: () => void }) {
  const [cfg, setCfg] = useState(getAi());
  const [setup, setSetup] = useState(false);
  const allDocs = useLiveQuery(() => db.docs.orderBy('updatedAt').reverse().toArray(), []) ?? [];
  const [taskDoc, setTaskDoc] = useState<number | ''>(doc.role === 'loesung' && doc.pairId ? doc.pairId : ''); const [taskFrom, setTaskFrom] = useState(1); const [taskTo, setTaskTo] = useState(1);
  const touched = useRef(false);   // Bereichs-/Aufgabenwahl vom Nutzer geändert? Sonst Standard (Zuordnung, alle Seiten bei Lösungsblatt)
  const isSol = doc.role === 'loesung' || doc.role === 'ausgefuellt';
  const [ownFrom, setOwnFrom] = useState(isSol ? 1 : page.index + 1); const [ownTo, setOwnTo] = useState(isSol ? 9999 : page.index + 1);   // meine Seiten (Lösungsblatt: standardmäßig alle)
  const ownDocPages = useLiveQuery(() => db.pages.where('docId').equals(doc.id!).sortBy('index'), [doc.id]) ?? [];
  const taskDocRec = allDocs.find(d => d.id === taskDoc);
  const autoPair = useRef(doc.role === 'loesung' && !!doc.pairId);
  useEffect(() => { if (autoPair.current && taskDocRec) { autoPair.current = false; setTaskTo(Math.min(taskDocRec.pageCount, 8)); } }, [taskDocRec]);
  const [models, setModels] = useState<string[]>([]);
  const loadModels = async () => { setErr(''); try { const l = await listModels(cfg.key); setModels(l); if (!l.includes(cfg.model) && l[0]) setCfg(c => ({ ...c, model: l[0] })); } catch (e) { setErr((e as Error).message); } };
  useEffect(() => { if (getAi().key) listModels(getAi().key).then(l => { setModels(l); const cur = getAi().model; if (l.length && !l.includes(cur)) { setAi(getAi().key, l[0]); setCfg(getAi()); } }).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [mode, setModeS] = useState<Mode>(loadPrefs().mode); const setMode = (m: Mode) => { setModeS(m); savePrefs({ mode: m }); };
  const [kind, setKindS] = useState<Kind>(loadPrefs().kind); const setKind = (k: Kind) => { setKindS(k); savePrefs({ kind: k }); };
  const subject = useLiveQuery(() => (doc.subjectId ? db.subjects.get(doc.subjectId) : undefined), [doc.subjectId]);
  const [extra, setExtra] = useState('');
  const [busy, setBusy] = useState(false); const [note, setNote] = useState(''); const [info, setInfo] = useState('');
  const [answer, setAnswer] = useState(''); const [err, setErr] = useState('');
  const ac = useRef<AbortController | null>(null);
  useEffect(() => () => ac.current?.abort(), []);

  const plan = (hi = false) => buildPlan(doc, page, content, touched.current ? { task: taskDocRec ? { doc: taskDocRec, from: taskFrom, to: taskTo } : null, ownFrom, ownTo, width: hi ? 2000 : 1200, quality: hi ? 0.92 : 0.75 } : { width: hi ? 2000 : 1200, quality: hi ? 0.92 : 0.75 });
  const promptFor = (pl: Awaited<ReturnType<typeof buildPlan>>, stitched = false) => buildPrompt({ mode, kind, extra, subject: subject?.name, title: doc.title, plan: pl, stitched: stitched && pl.imgs.length > 1, filled: doc.role === 'ausgefuellt' });
  const run = async () => {
    setBusy(true); setErr(''); setAnswer(''); setInfo(''); ac.current = new AbortController();
    try {
      const t0 = performance.now(); setInfo('Bilder werden erstellt…');
      const pl = await plan();
      const t1 = performance.now(); setInfo('Warte auf die KI…');
      let first = true;
      setAnswer(await askGemini(pl.imgs, promptFor(pl), ac.current.signal, t => { setAnswer(t); if (first) { first = false; setInfo(`Bilder: ${((t1 - t0) / 1000).toFixed(1)} s · erste Antwort nach ${((performance.now() - t1) / 1000).toFixed(1)} s (${cfg.model})`); } }, (sec, n) => setInfo(`Gemini ist gerade überlastet – neuer Versuch ${n}/3 in ${sec} s…`)));
    } catch (e) { if ((e as Error).name !== 'AbortError') setErr((e as Error).message); } finally { setBusy(false); }
  };
  useEffect(() => { if (autoRun && getAi().key) run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const lastPrompt = useRef('');
  /** Seiten an die Gemini-App geben (nutzt dein Gemini-Abo statt API-Key) */
  const sendApp = async () => {
    setBusy(true); setErr(''); setNote('');
    try { const pl = await plan(true); lastPrompt.current = promptFor(pl, true); setNote(await sendToGeminiApp(pl, doc.title, lastPrompt.current)); }
    catch (e) { if ((e as Error).name !== 'AbortError') setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 grid place-items-center p-4" onClick={onClose}>
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[var(--bg)] border border-[var(--line)] p-5 flex flex-col gap-3" onClick={e => e.stopPropagation()}>
        <div className="flex items-center"><h2 className="text-lg font-semibold flex-1">🤖 KI-Prüfung · Seite {page.index + 1}</h2><button className="touch-target px-3" onClick={onClose}>✕</button></div>

        {setup ? <div className="flex flex-col gap-2 text-sm">
          <p className="text-[var(--muted)]">Einmalig einen kostenlosen Gemini-Key holen: <b>aistudio.google.com</b> → „Get API key“ → Key kopieren und hier einfügen. Der Key bleibt nur auf diesem Gerät (wird nicht synchronisiert), dafür trägst du ihn auf jedem Gerät einmal ein.</p>
          <input className={inp} type="password" placeholder="Gemini API-Key (AIza…)" value={cfg.key} onChange={e => setCfg({ ...cfg, key: e.target.value })} autoComplete="off" />
          <div className="flex gap-2">
            {models.length ? <select className={inp} value={cfg.model} onChange={e => setCfg({ ...cfg, model: e.target.value })}>{models.map(m => <option key={m}>{m}</option>)}</select>
              : <input className={inp} placeholder={`Modell (Standard: ${DEFAULT_MODEL})`} value={cfg.model === DEFAULT_MODEL ? '' : cfg.model} onChange={e => setCfg({ ...cfg, model: e.target.value })} />}
            <button className={btn} disabled={cfg.key.trim().length < 20} onClick={loadModels} title="Modelle deines Keys abfragen">Modelle laden</button>
          </div>
          <p className="text-xs text-[var(--muted)]">„Modelle laden“ zeigt, was dein Key nutzen darf (Pro-Modelle stehen oben). Pro-Modelle sind im kostenlosen Kontingent oft stark begrenzt oder gesperrt – dann „flash“ nehmen.</p>
          <div className="flex gap-2"><button className={`${btn} bg-[var(--accent)] !text-black`} disabled={cfg.key.trim().length < 20} onClick={() => { setAi(cfg.key, cfg.model); setCfg(getAi()); setSetup(false); }}>Speichern</button>
            {getAi().key && <button className={btn} onClick={() => { setCfg(getAi()); setSetup(false); }}>Abbrechen</button>}</div>
        </div> : <>
          <div className="rounded-xl bg-[var(--surface)] p-3 flex flex-col gap-2 text-sm">
            <div className="flex items-center gap-2 flex-wrap"><b>Meine Seiten:</b> von
              <select className={`${inp} !bg-[var(--bg)] !w-24`} value={ownFrom} onChange={e => { touched.current = true; const v = +e.target.value; setOwnFrom(v); if (Math.min(ownTo, ownDocPages.length) < v) setOwnTo(v); }}>
                {ownDocPages.map(x => <option key={x.id} value={x.index + 1}>{x.index + 1}</option>)}</select> bis
              <select className={`${inp} !bg-[var(--bg)] !w-24`} value={Math.min(ownTo, ownDocPages.length || 1)} onChange={e => { touched.current = true; setOwnTo(+e.target.value); }}>
                {ownDocPages.filter(x => x.index + 1 >= ownFrom).map(x => <option key={x.id} value={x.index + 1}>{x.index + 1}</option>)}</select></div>
            <div><b>Aufgaben</b> stehen:{!taskDocRec && doc.role === 'loesung' && <span className="ml-2 text-amber-500">⚠ noch nicht gewählt – ohne Aufgabenblatt kennt die KI die Aufgaben nicht</span>}</div>
            <div className="flex gap-2">
              <select className={`${inp} !bg-[var(--bg)]`} value={taskDoc} onChange={e => { touched.current = true; setTaskDoc(e.target.value ? +e.target.value : ''); setTaskFrom(1); setTaskTo(1); }}>
                <option value="">– auf denselben Seiten wie meine Lösungen –</option>
                {allDocs.map(d => <option key={d.id} value={d.id}>{d.kind === 'pdf' ? '📄' : '✏️'} {d.role === 'arbeitsblatt' ? '📝 ' : ''}{d.title}</option>)}
              </select>
            </div>
            {taskDocRec && <div className="flex items-center gap-2 flex-wrap">Seite
              <select className={`${inp} !bg-[var(--bg)] !w-24`} value={taskFrom} onChange={e => { touched.current = true; const v = +e.target.value; setTaskFrom(v); if (taskTo < v) setTaskTo(v); }}>
                {Array.from({ length: taskDocRec.pageCount }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select> bis
              <select className={`${inp} !bg-[var(--bg)] !w-24`} value={taskTo} onChange={e => { touched.current = true; setTaskTo(+e.target.value); }}>
                {Array.from({ length: taskDocRec.pageCount }, (_, i) => i + 1).filter(n => n >= taskFrom).map(n => <option key={n} value={n}>{n}</option>)}</select></div>}
          </div>
          <div className="flex flex-wrap gap-2">{(Object.keys(MODES) as Mode[]).map(m => <button key={m} className={`${btn} text-sm ${mode === m ? 'ring-2 ring-[var(--accent)]' : ''}`} onClick={() => setMode(m)}>{LABEL[m]}</button>)}</div>
          {(mode === 'check' || mode === 'solution') && <div className="flex flex-wrap gap-1.5 items-center text-sm"><span className="text-[var(--muted)]">Aufgabenart</span>
            {(Object.keys(KINDS) as Kind[]).map(k => <button key={k} className={`touch-target px-3 rounded-xl text-sm bg-[var(--surface)] ${kind === k ? 'ring-2 ring-[var(--accent)]' : ''}`} onClick={() => { setKind(k); localStorage.setItem('ai.kind', k); }}>{KINDS[k].label}</button>)}</div>}
          <input className={inp} placeholder="Optional: eigene Frage, z. B. „Nur Aufgabe 3 prüfen“" value={extra} onChange={e => setExtra(e.target.value)} onKeyDown={e => e.key === 'Enter' && !busy && sendApp()} />
          <div className={`flex flex-col gap-2 rounded-xl border p-3 ${cfg.key ? 'border-[var(--accent)]/60' : 'border-[var(--line)]'}`}>
            <div className="flex gap-2 items-center flex-wrap">
              {cfg.key
                ? <button className={`${btn} bg-[var(--accent)] !text-black font-medium`} disabled={busy} onClick={run}>{busy ? 'Prüfe…' : '🤖 Direkt hier prüfen (empfohlen für mehrere Seiten)'}</button>
                : <button className={btn} onClick={() => setSetup(true)}>🔑 API-Key einrichten (optional)</button>}
              {busy && <button className={btn} onClick={() => ac.current?.abort()}>Abbrechen</button>}
              {cfg.key && <span className="flex-1" />}{cfg.key && <button className="text-sm underline text-[var(--muted)]" onClick={() => setSetup(true)}>Einstellungen</button>}
            </div>
            <label className="flex items-center gap-2 text-sm"><span className="text-[var(--muted)]">Modell</span>
            {models.length ? <select className={`${inp} !w-auto flex-1`} value={cfg.model} onChange={e => { setAi(cfg.key, e.target.value); setCfg(getAi()); }}>{models.map(m => <option key={m}>{m}</option>)}</select>
              : <span className="flex-1">{cfg.model} <span className="text-[var(--muted)]">(Liste wird geladen…)</span></span>}</label>
            <div className="text-xs text-[var(--muted)]">Sendet jede Seite als einzelnes Bild in voller Größe – so wird Handschrift gut gelesen. Kostenloser API-Key: ca. 20 Anfragen pro Tag und Modell.</div>
            {info && busy && <div className="text-xs text-[var(--muted)]">{info}</div>}
          </div>
          <div className="flex flex-col gap-2 rounded-xl border border-[var(--line)] p-3">
            <button className={`${btn} w-full`} disabled={busy} onClick={sendApp}>📤 An Gemini-App senden (nur für 1–2 Seiten)</button>
            <label className="flex items-center gap-2 text-xs text-[var(--muted)]"><input type="checkbox" defaultChecked={getOpenWeb()} onChange={e => setOpenWeb(e.target.checked)} /> Am PC zusätzlich gemini.google.com im Browser öffnen (aus, wenn du die Gemini-App nutzt)</label>
            <div className="text-xs text-[var(--muted)]">Tablet: Teilen-Menü → Gemini-App, die Frage ist schon dabei. PC: Bild wird kopiert, dann in Gemini mit Strg+V einfügen.</div>
            <div className="flex gap-2 items-center"><button className="text-sm underline text-[var(--muted)]" onClick={async () => { const t = lastPrompt.current || promptFor(await plan(true), true); await navigator.clipboard.writeText(t); setNote('Frage-Text kopiert.'); }}>📋 Frage kopieren</button></div>
            {note && <div className="text-xs text-[var(--muted)]">{note}</div>}
          </div>
          <p className="text-xs text-[var(--muted)]">Die Seiten werden als Bild an Google Gemini gesendet. Die KI kann sich irren, besonders bei Handschrift und Rechnungen – wichtige Ergebnisse selbst gegenprüfen.</p>
        </>}

        {err && <div className="text-sm text-red-500 whitespace-pre-wrap">❌ {err}</div>}
        {answer && !busy && info && <div className="text-xs text-[var(--muted)]">{info}</div>}
        {answer && <div className="text-sm whitespace-pre-wrap rounded-xl bg-[var(--surface)] p-3 select-text">{answer}</div>}
        {answer && <button className={`${btn} self-start text-sm`} onClick={() => navigator.clipboard.writeText(answer)}>📋 Antwort kopieren</button>}
      </div>
    </div>
  );
}
