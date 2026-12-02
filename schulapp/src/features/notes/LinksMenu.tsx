import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import type { Doc } from '../../db/schema';
import { Menu } from '../../components/Menu';

const MENTION = /\[\[([^\]]+)\]\]/g;

/** Verknüpfungen: ausgehende/eingehende Links (gezeichnete Rechtecke) und [[Notiztitel]]-Erwähnungen im Text. */
export function LinksMenu({ doc, onOpen }: { doc: Doc; onOpen: (id: number, page?: number) => void }) {
  const out = useLiveQuery(() => db.links.where('fromDocId').equals(doc.id!).toArray(), [doc.id]) ?? [];
  const inc = useLiveQuery(() => db.links.where('toDocId').equals(doc.id!).toArray(), [doc.id]) ?? [];
  const docs = useLiveQuery(() => db.docs.toArray(), []) ?? [];
  const byId = new Map(docs.map(d => [d.id!, d]));
  const byTitle = new Map(docs.map(d => [d.title.trim().toLowerCase(), d]));

  type Item = { key: string; doc?: Doc; page?: number; label: string; url?: string };
  const outgoing: Item[] = [
    ...out.map(l => ({ key: 'l' + l.id, doc: l.toDocId ? byId.get(l.toDocId) : undefined, page: l.toPage, url: l.url, label: l.url ?? '' })),
    ...[...doc.text.matchAll(MENTION)].map((m, i) => ({ key: 'm' + i, doc: byTitle.get(m[1].trim().toLowerCase()), label: `[[${m[1]}]]` })),
  ];
  const needle = `[[${doc.title.trim().toLowerCase()}]]`;
  const incoming: Item[] = [
    ...inc.filter(l => byId.has(l.fromDocId)).map(l => ({ key: 'i' + l.id, doc: byId.get(l.fromDocId), page: l.fromPage + 1, label: 'Link auf Seite ' + (l.fromPage + 1) })),
    ...docs.filter(d => d.id !== doc.id && d.text.toLowerCase().includes(needle)).map(d => ({ key: 'x' + d.id, doc: d, label: 'Erwähnung [[…]]' })),
  ];
  const row = (it: Item) => it.url
    ? <a key={it.key} href={it.url} target="_blank" rel="noopener noreferrer" className="touch-target px-3 rounded-xl hover:bg-[var(--surface)] flex items-center gap-2 text-sm truncate">🌐 <span className="truncate">{it.url}</span></a>
    : <button key={it.key} disabled={!it.doc} onClick={() => it.doc && onOpen(it.doc.id!, it.page)} className="touch-target px-3 rounded-xl hover:bg-[var(--surface)] text-left text-sm disabled:opacity-50">
      <div className="truncate">{it.doc ? (it.doc.kind === 'pdf' ? '📄 ' : '') + it.doc.title : `⚠ ${it.label} (nicht gefunden)`}</div>
      <div className="text-xs text-[var(--muted)]">{it.label}{it.page ? ` · S. ${it.page}` : ''}</div></button>;
  const n = outgoing.length + incoming.length;

  return (
    <Menu align="right" width="w-80" title="Verknüpfungen & Backlinks" button={<span className="text-sm">🔗{n > 0 && <b className="ml-1">{n}</b>}</span>}>
      <div className="p-1 flex flex-col gap-1 max-h-96 overflow-y-auto">
        <div className="text-xs uppercase tracking-wider text-[var(--muted)] px-2 pt-1">Verweist auf</div>
        {outgoing.length ? outgoing.map(row) : <div className="text-sm text-[var(--muted)] px-3 py-1">Keine. Nutze das 🔗-Werkzeug oder schreibe [[Titel]] in ein Textfeld.</div>}
        <div className="text-xs uppercase tracking-wider text-[var(--muted)] px-2 pt-2">Verlinkt von (Backlinks)</div>
        {incoming.length ? incoming.map(row) : <div className="text-sm text-[var(--muted)] px-3 py-1">Keine.</div>}
      </div>
    </Menu>
  );
}
