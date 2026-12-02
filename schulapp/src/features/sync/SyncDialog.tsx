import { useState } from 'react';
import { getCfg, getSession, setCfg, signIn, signOut, signUp } from './cloud';
import { syncNow, useSync } from './engine';
import { SETUP_SQL } from './sql';

const inp = 'touch-target w-full px-3 rounded-xl bg-[var(--surface)] outline-none';
const btn = 'touch-target px-4 rounded-xl bg-[var(--surface)] hover:brightness-125 disabled:opacity-50';
const when = (t: number) => (t ? new Date(t).toLocaleString('de-DE') : 'noch nie');

export function SyncDialog({ onClose }: { onClose: () => void }) {
  const st = useSync();
  const [cfg, setC] = useState(getCfg() ?? { url: '', key: '' });
  const [email, setEmail] = useState(getSession()?.email ?? ''); const [pw, setPw] = useState('');
  const [, force] = useState(0); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false); const [guide, setGuide] = useState(!getCfg());
  const ses = getSession(), configured = !!getCfg();
  const cfgOk = /^https?:\/\//.test(cfg.url.trim()) && cfg.key.trim().length >= 20;
  const run = async (f: () => Promise<void>) => { setBusy(true); setMsg(''); try { if (!configured || cfg.url.trim() !== getCfg()?.url || cfg.key.trim() !== getCfg()?.key) { if (!cfgOk) throw new Error('Bitte zuerst Project-URL und Key unter „Einrichtung“ eintragen.'); setCfg(cfg); } await f(); } catch (e) { setMsg('❌ ' + (e as Error).message); } finally { setBusy(false); force(n => n + 1); } };
  const saveCfg = () => { if (!/^https?:\/\//.test(cfg.url) || cfg.key.length < 20) return setMsg('❌ Bitte gültige Project-URL und anon/public-Key eintragen.'); setCfg(cfg); setMsg('✅ Gespeichert. Jetzt anmelden.'); force(n => n + 1); };
  const label = { off: 'Nicht verbunden', idle: 'Bereit', syncing: 'Gleiche ab…', ok: 'Alles abgeglichen ✅', offline: 'Offline – wird später abgeglichen', error: 'Fehler' }[st.status];

  return (
    <div className="fixed inset-0 z-50 bg-black/60 grid place-items-center p-4" onClick={onClose}>
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-[var(--bg)] border border-[var(--line)] p-5 flex flex-col gap-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-center"><h2 className="text-lg font-semibold flex-1">☁ Cloud-Sync</h2><button className="touch-target px-3" onClick={onClose}>✕</button></div>
        <p className="text-sm text-[var(--muted)]">Gleicht Notizen, PDFs, Scans, Bilder, Ordner und Berichte zwischen deinen Geräten ab. Die Daten liegen in <b>deinem eigenen</b> Supabase-Projekt. Bei Konflikten gewinnt die neuere Änderung.</p>

        {ses && configured && <div className="rounded-xl bg-[var(--surface)] p-3 flex flex-col gap-2 text-sm">
          <div>Angemeldet als <b>{ses.email}</b></div>
          <div>Status: <b>{label}</b>{st.error && <span className="text-red-500"> – {st.error}</span>}</div>
          <div>Letzter Abgleich: {when(st.last)}</div>
          <div className="flex gap-2 flex-wrap"><button className={`${btn} bg-[var(--accent)] !text-black`} disabled={st.status === 'syncing'} onClick={() => syncNow()}>🔄 Jetzt abgleichen</button>
            <button className={btn} onClick={() => { const c = getCfg(); if (!c) return; const link = location.origin + location.pathname + '#sync=' + btoa(unescape(encodeURIComponent(JSON.stringify(c)))); navigator.clipboard.writeText(link).then(() => setMsg('✅ Link kopiert. Schick ihn dir z. B. per WhatsApp und öffne ihn auf dem anderen Gerät – URL und Key sind dann schon eingetragen. (Passwort bleibt geheim, das tippst du selbst ein.)')); }}>🔗 Link fürs andere Gerät</button>
            <button className={btn} onClick={() => { signOut(); useSync.getState().set({ status: 'off' }); force(n => n + 1); }}>Abmelden</button></div>
        </div>}

        {!ses && <div className="flex flex-col gap-2">
          <input className={inp} type="email" placeholder="E-Mail" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" />
          <input className={inp} type="password" placeholder="Passwort (mind. 6 Zeichen)" value={pw} onChange={e => setPw(e.target.value)} autoComplete="current-password" />
          <div className="flex gap-2 flex-wrap">
            <button className={`${btn} bg-[var(--accent)] !text-black`} disabled={busy || !email || !pw}
 onClick={() => run(async () => { await signIn(email, pw); setMsg('✅ Angemeldet.'); syncNow(); })}>Anmelden</button>
            <button className={btn} disabled={busy || !email || pw.length < 6} onClick={() => run(async () => { const ok = await signUp(email, pw); setMsg(ok ? '✅ Konto erstellt und angemeldet.' : '📧 Bestätigungs-Mail wurde gesendet. Link öffnen, dann hier anmelden.'); if (ok) syncNow(); })}>Konto erstellen</button>
          </div>
        </div>}

        <button className="text-left text-sm underline text-[var(--muted)]" onClick={() => setGuide(!guide)}>{guide ? '▾' : '▸'} Einrichtung (einmalig, ca. 5 Minuten)</button>
        {guide && <div className="flex flex-col gap-3 text-sm">
          <ol className="list-decimal pl-5 flex flex-col gap-1.5">
            <li>Kostenloses Konto auf <b>supabase.com</b> anlegen, dann <b>New project</b> (Region „Frankfurt" wählen, Datenbank-Passwort merken).</li>
            <li>Im Projekt links <b>SQL Editor</b> → <b>New query</b> → das Skript unten einfügen → <b>Run</b>.</li>
            <li>Empfohlen: <b>Authentication → Providers → Email</b> → „Confirm email" ausschalten (sonst musst du die Mail bestätigen).</li>
            <li><b>Project Settings → API</b>: <b>Project URL</b> und den <b>anon public</b>-Key kopieren und hier einfügen. (Den „service_role"-Key niemals eintragen!)</li>
            <li>Auf jedem Gerät hier dieselben Werte eintragen und mit <b>derselben E-Mail</b> anmelden.</li>
          </ol>
          <div className="flex items-center gap-2"><span className="flex-1 text-[var(--muted)]">SQL-Skript</span><button className={btn} onClick={() => navigator.clipboard.writeText(SETUP_SQL).then(() => setMsg('✅ SQL kopiert.'))}>📋 Kopieren</button></div>
          <pre className="text-xs bg-[var(--surface)] rounded-xl p-3 max-h-40 overflow-auto whitespace-pre-wrap">{SETUP_SQL}</pre>
          <input className={inp} placeholder="Project URL, z. B. https://abcd.supabase.co" value={cfg.url} onChange={e => setC({ ...cfg, url: e.target.value })} />
          <input className={inp} placeholder="anon public key (eyJ…)" value={cfg.key} onChange={e => setC({ ...cfg, key: e.target.value })} />
          <button className={btn} onClick={saveCfg}>Server speichern</button>
        </div>}
        {msg && <div className="text-sm">{msg}</div>}
        <div className="text-xs text-[var(--muted)]">Tipp: Vor dem ersten Abgleich ein Backup machen (⋯ → Backup). Beide Geräte sollten halbwegs richtige Uhrzeiten haben, weil die neuere Änderung gewinnt.</div>
      </div>
    </div>
  );
}
