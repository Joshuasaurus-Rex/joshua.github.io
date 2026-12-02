/** Minimaler Supabase-Client per fetch (Anmeldung, Tabelle `records`, Storage-Bucket `blobs`). Keine Fremdbibliothek nötig. */
export interface Cfg { url: string; key: string }
export interface Session { access: string; refresh: string; exp: number; userId: string; email: string }
export interface RemoteRec { table_name: string; uid: string; data: Record<string, unknown>; modified: number; deleted: boolean; server_ts: string }

const CFG = 'sync.cfg', SES = 'sync.session';
export const getCfg = (): Cfg | null => { try { return JSON.parse(localStorage.getItem(CFG) ?? 'null'); } catch { return null; } };
export const setCfg = (c: Cfg | null) => (c ? localStorage.setItem(CFG, JSON.stringify({ url: c.url.trim().replace(/\/+$/, ''), key: c.key.trim() })) : localStorage.removeItem(CFG));
export const getSession = (): Session | null => { try { return JSON.parse(localStorage.getItem(SES) ?? 'null'); } catch { return null; } };
const setSession = (s: Session | null) => (s ? localStorage.setItem(SES, JSON.stringify(s)) : localStorage.removeItem(SES));

export class SyncError extends Error { constructor(msg: string, public offline = false, public status = 0) { super(msg); } }

async function raw(url: string, init: RequestInit): Promise<Response> {
  try { return await fetch(url, init); } catch { throw new SyncError('Keine Verbindung zum Server.', true); }
}
async function fail(r: Response): Promise<never> {
  let msg = ''; try { const j = await r.json(); msg = j.msg || j.error_description || j.message || j.error || ''; } catch { /* ignore */ }
  throw new SyncError(msg || `Serverfehler ${r.status}`, false, r.status);
}
const toSession = (j: { access_token: string; refresh_token: string; expires_in: number; user: { id: string; email: string } }): Session =>
  ({ access: j.access_token, refresh: j.refresh_token, exp: Date.now() + j.expires_in * 1000, userId: j.user.id, email: j.user.email });

export async function signIn(email: string, password: string) {
  const c = getCfg(); if (!c) throw new SyncError('Server nicht eingerichtet.');
  const r = await raw(`${c.url}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: c.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  if (!r.ok) await fail(r); setSession(toSession(await r.json()));
}
/** true = angemeldet, false = E-Mail-Bestätigung nötig */
export async function signUp(email: string, password: string): Promise<boolean> {
  const c = getCfg(); if (!c) throw new SyncError('Server nicht eingerichtet.');
  const r = await raw(`${c.url}/auth/v1/signup`, { method: 'POST', headers: { apikey: c.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  if (!r.ok) await fail(r); const j = await r.json();
  if (j.access_token) { setSession(toSession(j)); return true; } return false;
}
export const signOut = () => setSession(null);

async function token(): Promise<{ cfg: Cfg; ses: Session }> {
  const cfg = getCfg(); let ses = getSession(); if (!cfg || !ses) throw new SyncError('Nicht angemeldet.');
  if (ses.exp - 60_000 < Date.now()) {
    const r = await raw(`${cfg.url}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: { apikey: cfg.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: ses.refresh }) });
    if (!r.ok) { if (r.status === 400 || r.status === 401) setSession(null); await fail(r); }
    ses = toSession(await r.json()); setSession(ses);
  }
  return { cfg, ses };
}
const hdr = (cfg: Cfg, ses: Session, extra: Record<string, string> = {}) => ({ apikey: cfg.key, Authorization: `Bearer ${ses.access}`, ...extra });

/** Änderungen seit Cursor (gte → wiederholt höchstens die letzte Zeile, harmlos). */
export async function pullRecords(since: string): Promise<RemoteRec[]> {
  const { cfg, ses } = await token(), out: RemoteRec[] = []; let cursor = since;
  for (;;) {
    const q = `select=table_name,uid,data,modified,deleted,server_ts&order=server_ts.asc&limit=300${cursor ? `&server_ts=gte.${encodeURIComponent(cursor)}` : ''}`;
    const r = await raw(`${cfg.url}/rest/v1/records?${q}`, { headers: hdr(cfg, ses) }); if (!r.ok) await fail(r);
    const rows = (await r.json()) as RemoteRec[]; out.push(...rows);
    if (rows.length < 300) break;
    const next = rows[rows.length - 1].server_ts;
    if (next === cursor) break;                // Schutz vor Endlosschleife
    cursor = next;
  }
  const seen = new Set<string>(); return out.filter(x => { const k = x.table_name + ':' + x.uid; return seen.has(k) ? false : (seen.add(k), true); });
}
export async function pushRecords(rows: { table_name: string; uid: string; data: unknown; modified: number; deleted: boolean }[]) {
  if (!rows.length) return; const { cfg, ses } = await token();
  const r = await raw(`${cfg.url}/rest/v1/records?on_conflict=user_id,table_name,uid`, { method: 'POST', headers: hdr(cfg, ses, { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }),
    body: JSON.stringify(rows.map(x => ({ ...x, user_id: ses.userId }))) });
  if (!r.ok) await fail(r);
}
export async function uploadBlob(uid: string, data: Blob) {
  const { cfg, ses } = await token();
  const r = await raw(`${cfg.url}/storage/v1/object/blobs/${ses.userId}/${uid}`, { method: 'POST', headers: hdr(cfg, ses, { 'x-upsert': 'true', 'Content-Type': data.type || 'application/octet-stream' }), body: data });
  if (!r.ok) await fail(r);
}
export async function downloadBlob(uid: string): Promise<Blob> {
  const { cfg, ses } = await token();
  const r = await raw(`${cfg.url}/storage/v1/object/authenticated/blobs/${ses.userId}/${uid}`, { headers: hdr(cfg, ses) }); if (!r.ok) await fail(r);
  return r.blob();
}
