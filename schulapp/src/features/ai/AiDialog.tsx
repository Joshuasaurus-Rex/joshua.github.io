import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import type { Doc, Page, PageContent } from '../../db/schema';
import { renderPageJpeg } from './render';
import { askGemini, DEFAULT_MODEL, getAi, listModels, MODES, KINDS, setAi, type Kind, type Mode } from './gemini';

const inp = 'touch-target w-full px-3 rounded-xl bg-[var(--surface)] outline-none';
const btn = 'touch-target px-4 rounded-xl bg-[var(--surface)] hover:brightness-125 disabled:opacity-50';
const LABEL: Record<Mode, string> = { check: '✔ Ergebnisse prüfen', solution: '🧮 Lösungsweg zeigen', feedback: '✍ Feedback zum Text', explain: '📖 Erklären / Zusammenfassen' };

export function AiDialog({ doc, page, content, onClose }: { doc: Doc; page: Page; content: PageContent; onClose: () => void }) {
  const [cfg, setCfg] = useState(getAi());
  const [setup, setSetup] = useState(!cfg.key);
  const allDocs = useLiveQuery(() => db.docs.orderBy('updatedAt').reverse().toArray(), []) ?? [];
  const [taskDoc, setTaskDoc] = useState<number | ''>(doc.role === 'loesung' && doc.pairId ? doc.pairId : ''); const [taskFrom, setTaskFrom] = useState(1); const [taskTo, setTaskTo] = useState(1);
  const [ownTo, setOwnTo] = useState(page.index + 1);        // meine Lösungen: von dieser Seite bis ownTo
  const ownDocPages = useLiveQuery(() => db.pages.where('docId').equals(doc.id!).sortBy('index'), [doc.id]) ?? [];
  const taskDocRec = allDocs.find(d => d.id === taskDoc);
  const autoPair = useRef(doc.role === 'loesung' && !!doc.pairId);
  useEffect(() => { if (autoPair.current && taskDocRec) { autoPair.current = false; setTaskTo(Math.min(taskDocRec.pageCount, 8)); } }, [taskDocRec]);
  const [models, setModels] = useState<string[]>([]);
  const loadModels = async () => { setErr(''); try { const l = await listModels(cfg.key); setModels(l); if (!l.includes(cfg.model) && l[0]) setCfg(c => ({ ...c, model: l[0] })); } catch (e) { setErr((e as Error).message); } };
  useEffect(() => { if (getAi().key) listModels(getAi().key).then(l => { setModels(l); const cur = getAi().model; if (l.length && !l.includes(cur)) { setAi(getAi().key, l[0]); setCfg(getAi()); } }).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [mode, setMode] = useState<Mode>('check');
  const [kind, setKind] = useState<Kind>((localStorage.getItem('ai.kind') as Kind) in KINDS ? (localStorage.getItem('ai.kind') as Kind) : 'auto');
  const subject = useLiveQuery(() => (doc.subjectId ? db.subjects.get(doc.subjectId) : undefined), [doc.subjectId]);
  const [extra, setExtra] = useState('');
  const [busy, setBusy] = useState(false); const [note, setNote] = useState(''); const [info, setInfo] = useState('');
  const [answer, setAnswer] = useState(''); const [err, setErr] = useState('');
  const ac = useRef<AbortController | null>(null);
  useEffect(() => () => ac.current?.abort(), []);

  const nTask = taskDocRec ? Math.max(1, taskTo - taskFrom + 1) : 0, nOwn = Math.max(1, ownTo - page.index);
  /** Bilder in Reihenfolge: [Aufgabenseiten…, meine Seiten…] */
  const buildImages = async () => {
    const imgs: string[] = [];
    const asContent = (p: Page): PageContent => ({ strokes: p.strokes, shapes: p.shapes, textBoxes: p.textBoxes, images: p.images ?? [] });
    if (taskDocRec) {
      const tps = (await db.pages.where('docId').equals(taskDocRec.id!).sortBy('index')).filter(x => x.index >= taskFrom - 1 && x.index <= taskTo - 1);
      if (!tps.length) throw new Error('Aufgabenblatt: Seiten nicht gefunden.');
      for (const tp of tps) imgs.push(await renderPageJpeg(taskDocRec, tp, asContent(tp)));
    }
    for (const p of ownDocPages.filter(x => x.index >= page.index && x.index <= ownTo - 1)) imgs.push(await renderPageJpeg(doc, p, p.id === page.id ? content : asContent(p)));
    if (imgs.length > 8) throw new Error('Maximal 8 Seiten auf einmal.');
    return imgs;
  };
  const kindText = () => (mode === 'check' || mode === 'solution' ? `\n\nAufgabenart (hat Vorrang vor dem Zeilenformat oben, falls es sich widerspricht): ${KINDS[kind].text}` : '') + (subject ? `\n\nFach: ${subject.name}.` : '');
  const prefix = () => taskDocRec
    ? `Du bekommst ${nTask + nOwn} Bilder. Die ersten ${nTask} Bild(er) sind das Aufgabenblatt (die Aufgaben), die letzten ${nOwn} Bild(er) sind meine handschriftliche Bearbeitung dazu (zusammenhängend über mehrere Seiten). Beurteile meine Lösungen zu den Aufgaben. Löse die Aufgaben dafür selbst und vergleiche mit meinen Antworten.\n\n`
    : nOwn > 1 ? `Du bekommst ${nOwn} aufeinanderfolgende Seiten, die zusammengehören.\n\n` : '';
  const run = async () => {
    setBusy(true); setErr(''); setAnswer(''); setInfo(''); ac.current = new AbortController();
    try {
      const t0 = performance.now(); setInfo('Bilder werden erstellt…');
      const imgs = await buildImages();
      const t1 = performance.now(); setInfo('Warte auf die KI…');
      const prompt = prefix() + MODES[mode] + kindText() + (extra.trim() ? `\n\nZusätzliche Frage/Hinweis von mir: ${extra.trim()}` : '') + `\n\nThema/Titel: ${doc.title}.`;
      let first = true;
      setAnswer(await askGemini(imgs, prompt, ac.current.signal, t => { setAnswer(t); if (first) { first = false; setInfo(`Bilder: ${((t1 - t0) / 1000).toFixed(1)} s · erste Antwort nach ${((performance.now() - t1) / 1000).toFixed(1)} s (${cfg.model})`); } }, (sec, n) => setInfo(`Gemini ist gerade überlastet – neuer Versuch ${n}/3 in ${sec} s…`)));
    } catch (e) { if ((e as Error).name !== 'AbortError') setErr((e as Error).message); } finally { setBusy(false); }
  };

  const promptText = () => prefix() + MODES[mode] + kindText() + (extra.trim() ? `\n\nZusätzliche Frage/Hinweis von mir: ${extra.trim()}` : '');
  /** Seite als Bild an die Gemini-App/Website geben (nutzt dein Gemini-Abo statt API-Key) */
  const sendApp = async () => {
    setBusy(true); setErr(''); setNote('');
    try {
      const imgs = await buildImages();
      const files = imgs.map((b64, i) => new File([Uint8Array.from(atob(b64), ch => ch.charCodeAt(0))], `${imgs.length > 1 ? (i < nTask ? `Aufgaben-${i + 1}` : `Loesungen-${i - nTask + 1}`) : doc.title.replace(/[\\/:*?"<>|]/g, '_')}.jpg`, { type: 'image/jpeg' }));
      const file = files[0];
      if (navigator.canShare?.({ files })) {
        await navigator.share({ files, text: promptText() });
        setNote('Im Teilen-Menü die Gemini-App wählen. Die Frage ist schon als Text dabei.');
      } else {
        let copied = false;
        try {
          if (files.length > 1) throw new Error('mehrere Bilder → Download');
          const bmp = await createImageBitmap(file), cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height;
          cv.getContext('2d')!.drawImage(bmp, 0, 0);
          const png = await new Promise<Blob>((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error('png'))), 'image/png'));
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]); copied = true;
        } catch { /* Zwischenablage nicht verfügbar → Download */ }
        if (!copied) for (const f of files) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
        if (!copied) await navigator.clipboard.writeText(promptText()).catch(() => {});
        window.open('https://gemini.google.com/app', '_blank', 'noopener');
        setNote(copied ? 'Bild ist in der Zwischenablage. In Gemini zuerst Strg+V (Bild einfügen). Danach hier „📋 Frage kopieren“ und ebenfalls einfügen.' : 'Bild(er) heruntergeladen – in Gemini hineinziehen bzw. über „+“ hochladen (erst Aufgaben, dann Lösungen). Die Frage ist in der Zwischenablage (Strg+V).');
      }
    } catch (e) { if ((e as Error).name !== 'AbortError') setErr((e as Error).message); } finally { setBusy(false); }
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
            <div className="flex items-center gap-2 flex-wrap"><b>Meine Lösungen:</b> ab Seite {page.index + 1} bis
              <select className={`${inp} !bg-[var(--bg)] !w-24`} value={ownTo} onChange={e => setOwnTo(+e.target.value)}>
                {ownDocPages.filter(x => x.index >= page.index).map(x => <option key={x.id} value={x.index + 1}>Seite {x.index + 1}</option>)}</select></div>
            <div><b>Aufgaben</b> stehen:</div>
            <div className="flex gap-2">
              <select className={`${inp} !bg-[var(--bg)]`} value={taskDoc} onChange={e => { setTaskDoc(e.target.value ? +e.target.value : ''); setTaskFrom(1); setTaskTo(1); }}>
                <option value="">– auf denselben Seiten wie meine Lösungen –</option>
                {allDocs.map(d => <option key={d.id} value={d.id}>{d.kind === 'pdf' ? '📄' : '✏️'} {d.role === 'arbeitsblatt' ? '📝 ' : ''}{d.title}</option>)}
              </select>
            </div>
            {taskDocRec && <div className="flex items-center gap-2 flex-wrap">Seite
              <select className={`${inp} !bg-[var(--bg)] !w-24`} value={taskFrom} onChange={e => { const v = +e.target.value; setTaskFrom(v); if (taskTo < v) setTaskTo(v); }}>
                {Array.from({ length: taskDocRec.pageCount }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select> bis
              <select className={`${inp} !bg-[var(--bg)] !w-24`} value={taskTo} onChange={e => setTaskTo(+e.target.value)}>
                {Array.from({ length: taskDocRec.pageCount }, (_, i) => i + 1).filter(n => n >= taskFrom).map(n => <option key={n} value={n}>{n}</option>)}</select></div>}
          </div>
          <label className="flex items-center gap-2 text-sm"><span className="text-[var(--muted)]">Modell</span>
            {models.length ? <select className={`${inp} !w-auto flex-1`} value={cfg.model} onChange={e => { setAi(cfg.key, e.target.value); setCfg(getAi()); }}>{models.map(m => <option key={m}>{m}</option>)}</select>
              : <span className="flex-1">{cfg.model} <span className="text-[var(--muted)]">(Liste wird geladen…)</span></span>}</label>
          <div className="flex flex-wrap gap-2">{(Object.keys(MODES) as Mode[]).map(m => <button key={m} className={`${btn} text-sm ${mode === m ? 'ring-2 ring-[var(--accent)]' : ''}`} onClick={() => setMode(m)}>{LABEL[m]}</button>)}</div>
          {(mode === 'check' || mode === 'solution') && <div className="flex flex-wrap gap-1.5 items-center text-sm"><span className="text-[var(--muted)]">Aufgabenart</span>
            {(Object.keys(KINDS) as Kind[]).map(k => <button key={k} className={`touch-target px-3 rounded-xl text-sm bg-[var(--surface)] ${kind === k ? 'ring-2 ring-[var(--accent)]' : ''}`} onClick={() => { setKind(k); localStorage.setItem('ai.kind', k); }}>{KINDS[k].label}</button>)}</div>}
          <input className={inp} placeholder="Optional: eigene Frage, z. B. „Nur Aufgabe 3 prüfen“" value={extra} onChange={e => setExtra(e.target.value)} onKeyDown={e => e.key === 'Enter' && !busy && run()} />
          <div className="flex gap-2 items-center">
            <button className={`${btn} bg-[var(--accent)] !text-black`} disabled={busy} onClick={run}>{busy ? 'Prüfe…' : '🤖 Prüfen'}</button>
            {busy && <button className={btn} onClick={() => ac.current?.abort()}>Abbrechen</button>}
            <span className="flex-1" /><button className="text-sm underline text-[var(--muted)]" onClick={() => setSetup(true)}>Einstellungen</button>
          </div>
          {info && busy && <div className="text-xs text-[var(--muted)]">{info}</div>}
          <p className="text-xs text-[var(--muted)]">Die Seite wird als Bild an Google Gemini gesendet. Die KI kann sich irren, besonders bei Handschrift und Rechnungen – wichtige Ergebnisse selbst gegenprüfen.</p>
        </>}

        <div className="flex flex-col gap-2 rounded-xl border border-[var(--line)] p-3">
          <div className="text-sm font-medium">Mit deinem Gemini-Abo (ohne API-Key)</div>
          <div className="flex flex-wrap gap-2 items-center">
            <button className={btn} disabled={busy} onClick={sendApp}>📤 Seite an Gemini-App senden</button>
            <button className={`${btn} text-sm`} onClick={() => navigator.clipboard.writeText(promptText()).then(() => setNote('Frage-Text kopiert.'))}>📋 Frage kopieren</button>
          </div>
          {note && <div className="text-xs text-[var(--muted)]">{note}</div>}
        </div>
        {err && <div className="text-sm text-red-500 whitespace-pre-wrap">❌ {err}</div>}
        {answer && !busy && info && <div className="text-xs text-[var(--muted)]">{info}</div>}
        {answer && <div className="text-sm whitespace-pre-wrap rounded-xl bg-[var(--surface)] p-3 select-text">{answer}</div>}
        {answer && <button className={`${btn} self-start text-sm`} onClick={() => navigator.clipboard.writeText(answer)}>📋 Antwort kopieren</button>}
      </div>
    </div>
  );
}
