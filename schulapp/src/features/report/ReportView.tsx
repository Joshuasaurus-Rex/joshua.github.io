import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import type { Report } from '../../db/schema';
import { download } from '../pdf/export';
import { Menu } from '../../components/Menu';
import { SignaturePad } from './SignaturePad';
import { getSig, setSig, sigBytes } from '../../lib/signature';
import { nachweisPdf, pdfFirstPageUrl } from './nachweisPdf';
import { DAYS, PLACEHOLDERS, dayData, de, defaultTemplate, deNum, deNum1, type Day, docxToHtml, fillTemplate, iso, isoWeek, mondayOfWeek, scanTemplate, type ReportData } from './docx';

const profile = () => JSON.parse(localStorage.getItem('azubi') ?? '{}') as { name?: string; beruf?: string; jahr?: string; abteilung?: string; stunden?: string };
const field = 'touch-target bg-[var(--surface)] rounded-xl px-3 outline-none w-full';
const Lbl = ({ t, children }: { t: string; children: React.ReactNode }) => <label className="flex flex-col gap-1 text-sm"><span className="text-[var(--muted)]">{t}</span>{children}</label>;

export function ReportView() {
  const reports = useLiveQuery(() => db.reports.toArray().then(r => r.sort((a, b) => b.year - a.year || b.week - a.week)), []) ?? [];
  const templates = useLiveQuery(() => db.templates.toArray(), []) ?? [];
  const [tplId, setTplId] = useState<number>(() => { if (!localStorage.getItem('tplNachweis')) { localStorage.setItem('tplNachweis', '1'); localStorage.setItem('tplId', '0'); return 0; } return Number(localStorage.getItem('tplId') ?? 0); });   // einmalig auf die neue Standardvorlage umstellen   // 0 = Standardvorlage
  const [edit, setEdit] = useState<Partial<Report> | null>(null);
  const [check, setCheck] = useState<{ found: string[]; unknown: string[] } | null>(null);
  const [tplMsg, setTplMsg] = useState('');
  const [sigOpen, setSigOpen] = useState(false); const [sig, setSigState] = useState(getSig());

  const loadTemplate = async (id = tplId): Promise<ArrayBuffer | Uint8Array> => {
    const t = id ? templates.find(x => x.id === id) : undefined, rec = t && (await db.blobs.get(t.blobId));
    return rec ? rec.data.arrayBuffer() : defaultTemplate();
  };
  useEffect(() => { localStorage.setItem('tplId', String(tplId)); loadTemplate().then(b => { try { const c = scanTemplate(b); setCheck(c); setTplMsg(c.found.length ? '' : 'Diese Vorlage enthält keine Platzhalter – es würde nichts eingetragen. Wähle „Standardvorlage“ (dein Ausbildungsnachweis).'); } catch { setCheck(null); setTplMsg('Vorlage konnte nicht gelesen werden.'); } }); }, [tplId, templates.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const upload = async (f: File | undefined) => {
    if (!f) return;
    try {
      const buf = await f.arrayBuffer(); scanTemplate(buf);                                  // Prüft, dass es ein lesbares .docx ist
      const blobId = (await db.blobs.add({ name: f.name, mime: f.type, data: new Blob([buf]), createdAt: Date.now() })) as number;
      setTplId((await db.templates.add({ name: f.name, blobId })) as number);
    } catch (e) { setTplMsg('Keine gültige .docx-Datei: ' + (e as Error).message); }
  };
  const newReport = () => {
    const { year, week } = isoWeek(new Date()), mon = mondayOfWeek(year, week), pr = profile();
    setEdit({ week, year, dateFrom: iso(mon), dateTo: iso(new Date(+mon + 4 * 864e5)), tasks: '', school: '', hours: 0, hoursSchool: 0, templateId: tplId, ...{ _p: pr } });
  };

  return (
    <div className="flex-1 min-w-0 overflow-y-auto p-4 md:p-8">
      <div className="max-w-4xl mx-auto flex flex-col gap-6">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-2xl font-semibold flex-1">Ausbildungsnachweise</h1>
          <button className="touch-target px-6 rounded-2xl bg-[var(--accent)] text-black font-semibold text-lg" onClick={newReport}>＋ Neuen Ausbildungsnachweis erstellen</button>
        </div>

        {edit && <Editor key={JSON.stringify([edit.id, edit.week, edit.year])} initial={edit} tplId={tplId} loadTemplate={loadTemplate} onClose={() => setEdit(null)} />}

        <section className="rounded-2xl border border-[var(--line)] p-4 flex flex-col gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-semibold flex-1">Word-Vorlage</h2>
            <select className="touch-target bg-[var(--surface)] rounded-xl px-3" value={tplId} onChange={e => setTplId(+e.target.value)}>
              <option value={0}>Standardvorlage</option>{templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
            <label className="touch-target px-4 rounded-xl bg-[var(--surface)] grid place-items-center cursor-pointer">⬆ Eigene .docx hochladen
              <input type="file" hidden accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} /></label>
            <button className="touch-target px-4 rounded-xl bg-[var(--surface)]" onClick={() => download(new Blob([defaultTemplate() as BlobPart]), 'Ausbildungsnachweis-Vorlage.docx')}>⬇ Standardvorlage laden</button>
          </div>
          {tplMsg && <div className="text-red-500 text-sm">{tplMsg}</div>}
          <p className="text-sm text-[var(--muted)]">Schreibe in deine Word-Vorlage Platzhalter in geschweiften Klammern, z. B. <code>{'{kw}'}</code> oder <code>{'{taetigkeiten}'}</code>. Beim Erstellen werden sie ersetzt, das Layout bleibt wie in deiner Datei.</p>
          <div className="flex flex-wrap gap-1.5">
            {PLACEHOLDERS.map(([k, l]) => <span key={k} title={l} className={`px-2 py-1 rounded-lg text-xs font-mono ${check?.found.includes(k) ? 'bg-green-500/20 text-green-500' : 'bg-[var(--surface)] text-[var(--muted)]'}`}>{`{${k}}`}</span>)}
          </div>
          {check && <div className="text-xs text-[var(--muted)]">Grün = in der gewählten Vorlage gefunden. {check.unknown.length > 0 && <span className="text-amber-500">Unbekannt (bleibt leer): {check.unknown.map(u => `{${u}}`).join(' ')}</span>}</div>}
        </section>

        <section className="rounded-2xl border border-[var(--line)] p-4 flex items-center gap-3 flex-wrap">
          <h2 className="font-semibold flex-1">Meine Unterschrift</h2>
          {sig ? <img src={sig} alt="Unterschrift" className="h-12 bg-white rounded-lg px-2" /> : <span className="text-sm text-[var(--muted)]">noch keine gespeichert</span>}
          <button className="touch-target px-4 rounded-xl bg-[var(--surface)]" onClick={() => setSigOpen(true)}>✍ {sig ? 'Neu zeichnen' : 'Unterschrift zeichnen'}</button>
          {sig && <button className="touch-target px-4 rounded-xl bg-[var(--surface)] text-red-500" onClick={() => { setSig(''); setSigState(''); }}>Löschen</button>}
        </section>
        {sigOpen && <SignaturePad onClose={() => setSigOpen(false)} onSaved={() => setSigState(getSig())} />}

        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Bisherige Nachweise</h2>
          {!reports.length && <div className="text-[var(--muted)] p-4 rounded-2xl border border-dashed border-[var(--line)]">Noch keine Nachweise. Mit dem Button oben legst du den ersten an.</div>}
          {reports.map(r => <div key={r.id} className="flex items-center gap-2 rounded-2xl bg-[var(--surface)] p-3">
            <button className="flex-1 text-left" onClick={() => setEdit(r)}><b>KW {r.week} / {r.year}</b> <span className="text-[var(--muted)] text-sm">{de(r.dateFrom)} – {de(r.dateTo)} · {r.hours + (r.hoursSchool ?? 0)} h</span>
              <div className="text-sm text-[var(--muted)] truncate">{r.tasks.split('\n')[0]}</div></button>
            <Menu button="⋯" align="right" width="w-44">{close => <button className="w-full text-left touch-target px-3 rounded-xl text-red-500 hover:bg-[var(--bg)]" onClick={() => { if (confirm('Nachweis löschen?')) db.reports.delete(r.id!); close(); }}>Löschen</button>}</Menu>
          </div>)}
        </section>
      </div>
    </div>
  );
}

function Editor({ initial, tplId, loadTemplate, onClose }: { initial: Partial<Report> & { _p?: ReturnType<typeof profile> }; tplId: number; loadTemplate: (id?: number) => Promise<ArrayBuffer | Uint8Array>; onClose: () => void }) {
  const pr = initial._p ?? profile();
  const [name, setName] = useState(pr.name ?? ''); const [beruf, setBeruf] = useState(pr.beruf ?? ''); const [jahr, setJahr] = useState(pr.jahr ?? '');
  const [week, setWeek] = useState(initial.week ?? 1); const [year, setYear] = useState(initial.year ?? new Date().getFullYear());
  const [from, setFrom] = useState(initial.dateFrom ?? ''); const [to, setTo] = useState(initial.dateTo ?? '');
  const [abt, setAbt] = useState(initial.abteilung ?? pr.abteilung ?? ''); const [bem, setBem] = useState(initial.bemerkungen ?? '');
  const [days, setDays] = useState<Day[]>(() => initial.days ?? DAYS.map(() => ({ text: '', hours: pr.stunden ?? '7,8' })));
  const setDay = (i: number, p: Partial<Day>) => setDays(d => d.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const [html, setHtml] = useState(''); const [img, setImg] = useState(''); const [err, setErr] = useState(''); const [pick, setPick] = useState<number | null>(null);
  const dd = useMemo(() => dayData(days), [days]);
  const hasSig = !!getSig(); const [useSig, setUseSig] = useState(true); const sigPng = () => (hasSig && useSig ? sigBytes(getSig()) : undefined);
  const dayDate = (i: number) => iso(new Date(+new Date(from + 'T12:00:00Z') + i * 864e5));

  const setWeekYear = (w: number, y: number) => { setWeek(w); setYear(y); if (w >= 1 && w <= 53) { const m = mondayOfWeek(y, w); setFrom(iso(m)); setTo(iso(new Date(+m + 4 * 864e5))); } };
  const data: ReportData = useMemo(() => ({
    name, beruf, ausbildungsjahr: jahr, kw: String(week), jahr: String(year), von: de(from), bis: de(to), von_kurz: de(from).slice(0, 6), bis_kurz: de(to).slice(0, 6),
    abteilung: abt, bemerkungen: bem, taetigkeiten: days.map(d => d.text).filter(Boolean).join('\n'), schule: '',
    stunden_betrieb: deNum(dd.total), stunden_schule: '0', stunden_gesamt: deNum1(dd.total), datum: de(iso(new Date())), ...dd.data,
  }), [name, beruf, jahr, week, year, from, to, abt, bem, days, dd]);

  const build = async () => {
    setErr('');
    try { localStorage.setItem('azubi', JSON.stringify({ name, beruf, jahr, abteilung: abt, stunden: days.find(d => d.hours)?.hours ?? '7,8' })); return fillTemplate(await loadTemplate(tplId), data, sigPng()); }
    catch (e) { const er = e as { properties?: { errors?: { properties?: { explanation?: string } }[] }; message?: string };
      setErr('Vorlage konnte nicht befüllt werden. ' + (er.properties?.errors?.map(x => x.properties?.explanation).filter(Boolean).join(' ') || er.message)); return null; }
  };
  const save = async () => {
    const rec = { templateId: tplId, week, year, dateFrom: from, dateTo: to, tasks: data.taetigkeiten, school: '', hours: dd.total, hoursSchool: 0, days, bemerkungen: bem, abteilung: abt, createdAt: Date.now() };
    initial.id ? await db.reports.update(initial.id, rec) : await db.reports.add(rec as Report);
  };
  const doDocx = async () => { const b = await build(); if (b) { download(b, `Ausbildungsnachweis_KW${week}_${year}.docx`); save(); } };
  const builtin = tplId === 0;   // eingebaute Vorlage → echtes 1:1-PDF möglich
  const doPreview = async () => { setImg(''); setHtml(''); if (builtin) { try { setImg(await pdfFirstPageUrl(await nachweisPdf(data, sigPng()))); } catch (e) { setErr('Vorschau fehlgeschlagen: ' + (e as Error).message); } return; } const b = await build(); if (b) setHtml(await docxToHtml(b)); };
  const doPdf = async () => {
    if (builtin) { try { download(await nachweisPdf(data, sigPng()), `Ausbildungsnachweis_KW${week}_${year}.pdf`); save(); } catch (e) { setErr('PDF fehlgeschlagen: ' + (e as Error).message); } return; }
    const b = await build(); if (!b) return; const h = await docxToHtml(b), w = window.open('', '_blank'); if (!w) return setErr('Pop-up wurde blockiert. Bitte erlauben.');
    w.document.write(`<!doctype html><title>Ausbildungsnachweis KW${week}</title><style>body{font:12pt Arial;margin:2cm}table{border-collapse:collapse;width:100%}td,th{border:1px solid #888;padding:4px 6px;vertical-align:top}</style>${h}`);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 300); save();
  };

  return (
    <section className="rounded-2xl border-2 border-[var(--accent)] p-4 flex flex-col gap-4">
      <div className="flex items-center"><h2 className="text-lg font-semibold flex-1">{initial.id ? 'Nachweis bearbeiten' : 'Neuer Ausbildungsnachweis'}</h2><button className="touch-target px-3" onClick={onClose}>✕</button></div>
      <div className="grid sm:grid-cols-3 gap-3">
        <Lbl t="Name"><input className={field} value={name} onChange={e => setName(e.target.value)} /></Lbl>
        <Lbl t="Ausbildungsberuf"><input className={field} value={beruf} onChange={e => setBeruf(e.target.value)} /></Lbl>
        <Lbl t="Ausbildungsjahr"><input className={field} value={jahr} onChange={e => setJahr(e.target.value)} placeholder="z. B. 2" /></Lbl>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Lbl t="Kalenderwoche"><input type="number" min={1} max={53} className={field} value={week} onChange={e => setWeekYear(+e.target.value, year)} /></Lbl>
        <Lbl t="Jahr"><input type="number" className={field} value={year} onChange={e => setWeekYear(week, +e.target.value)} /></Lbl>
        <Lbl t="Von"><input type="date" className={field} value={from} onChange={e => setFrom(e.target.value)} /></Lbl>
        <Lbl t="Bis"><input type="date" className={field} value={to} onChange={e => setTo(e.target.value)} /></Lbl>
      </div>
      <Lbl t="Ausbildungsabteilung"><input className={field} value={abt} onChange={e => setAbt(e.target.value)} placeholder="z. B. Kundenbetreuung" /></Lbl>
      <div className="flex flex-col gap-3">
        {DAYS.map(([k, label], i) => { const n = days[i].text.split('\n').filter(l => l.trim()).length; return (
          <div key={k} className="rounded-xl border border-[var(--line)] p-3 flex flex-col gap-2">
            <div className="flex items-center gap-2 flex-wrap"><b className="flex-1">{label} <span className="font-normal text-[var(--muted)] text-sm">{de(dayDate(i)).slice(0, 6)}</span></b>
              <span className={`text-xs ${n > 4 ? 'text-red-500' : 'text-[var(--muted)]'}`}>{n}/4 Zeilen</span>
              <button className="touch-target px-3 rounded-xl bg-[var(--surface)] text-sm" onClick={() => setPick(pick === i ? null : i)}>📝 Mitschriften</button>
              <label className="flex items-center gap-1 text-sm">Std. <input inputMode="decimal" className={`${field} !w-20 text-center`} value={days[i].hours} onChange={e => setDay(i, { hours: e.target.value })} /></label></div>
            {pick === i && <NotePicker from={dayDate(i)} to={dayDate(i)} onAdd={t => { setDay(i, { text: (days[i].text ? days[i].text + '\n' : '') + t.split('\n').filter(l => l.startsWith('•')).map(l => l.slice(2)).join('\n') }); setPick(null); }} />}
            <textarea className={`${field} py-2 min-h-24`} rows={4} value={days[i].text} onChange={e => setDay(i, { text: e.target.value })} placeholder={'Eine Tätigkeit pro Zeile (max. 4 Zeilen)'} />
          </div>); })}
      </div>
      {dd.overflow.length > 0 && <div className="text-amber-500 text-sm">Mehr als 4 Zeilen bei {dd.overflow.join(', ')}: Die Vorlage hat nur 4 Zeilen pro Tag, der Rest wird an Zeile 4 angehängt.</div>}
      <div className="flex items-center gap-4 flex-wrap"><div className="text-lg">Wochenstunden: <b>{deNum1(dd.total)}</b></div></div>
      {hasSig && <label className="flex items-center gap-2 touch-target"><input type="checkbox" className="w-5 h-5" checked={useSig} onChange={e => setUseSig(e.target.checked)} />✍ Meine Unterschrift einfügen</label>}
      <Lbl t="Besondere Bemerkungen"><textarea className={`${field} py-2 min-h-20`} value={bem} onChange={e => setBem(e.target.value)} /></Lbl>
      {err && <div className="text-red-500 text-sm">{err}</div>}
      <div className="flex flex-wrap gap-2">
        <button className="touch-target px-5 rounded-xl bg-[var(--accent)] text-black font-medium" onClick={doDocx}>⬇ Word (.docx)</button>
        <button className="touch-target px-5 rounded-xl bg-[var(--surface)]" onClick={doPdf}>⬇ PDF</button>
        <button className="touch-target px-5 rounded-xl bg-[var(--surface)]" onClick={doPreview}>👁 Vorschau</button>
        <button className="touch-target px-5 rounded-xl bg-[var(--surface)]" onClick={async () => { await save(); onClose(); }}>💾 Speichern</button>
      </div>
      {img && <img src={img} alt="Vorschau" className="rounded-xl bg-white w-full max-w-3xl mx-auto" />}
      {html && <div className="rounded-xl bg-white text-black p-6 overflow-auto max-h-[60vh] [&_table]:border-collapse [&_td]:border [&_td]:border-gray-400 [&_td]:p-1.5" dangerouslySetInnerHTML={{ __html: html }} />}
      {html && <p className="text-xs text-[var(--muted)]">Vereinfachte Vorschau – das genaue Layout siehst du in der Word-Datei. Beim PDF-Druck „Als PDF speichern" wählen.</p>}
    </section>
  );
}

/** Notizen/PDFs aus dem Zeitraum auswählen und als Stichpunkte übernehmen. */
function NotePicker({ from, to, onAdd }: { from: string; to: string; onAdd: (t: string) => void }) {
  const docs = useLiveQuery(() => db.docs.where('date').between(from, to, true, true).toArray(), [from, to]) ?? [];
  const subjects = useLiveQuery(() => db.subjects.toArray(), []) ?? [];
  const [off, setOff] = useState<Set<number>>(new Set());
  const lines = (id: number) => {
    const d = docs.find(x => x.id === id)!, s = subjects.find(x => x.id === d.subjectId)?.name;
    const typed = d.kind === 'note' ? d.text.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 3).map(l => `  – ${l}`) : [];
    return [`• ${s ? s + ': ' : ''}${d.title}`, ...typed].join('\n');
  };
  return <div className="rounded-xl border border-[var(--line)] p-3 flex flex-col gap-2">
    {!docs.length && <div className="text-[var(--muted)]">Keine Notizen mit Datum zwischen {de(from)} und {de(to)}.</div>}
    {docs.map(d => <label key={d.id} className="flex items-center gap-2 touch-target"><input type="checkbox" className="w-5 h-5" checked={!off.has(d.id!)} onChange={() => setOff(o => { const n = new Set(o); n.has(d.id!) ? n.delete(d.id!) : n.add(d.id!); return n; })} />
      <span className="truncate">{d.kind === 'pdf' ? '📄 ' : ''}{d.title}</span><span className="text-xs text-[var(--muted)]">{de(d.date)}</span></label>)}
    {docs.length > 0 && <button className="touch-target px-4 rounded-xl bg-[var(--accent)] text-black self-start" onClick={() => onAdd(docs.filter(d => !off.has(d.id!)).map(d => lines(d.id!)).join('\n'))}>Übernehmen</button>}
    <div className="text-xs text-[var(--muted)]">Übernommen werden Titel, Fach und getippter Text. Handschrift kann nicht ausgelesen werden.</div>
  </div>;
}
