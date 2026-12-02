/** Reine Optik (wird nicht exportiert): Lochung im Blatt + Heftrücken mit Ringen in der Fachfarbe. Positionen in % der Seite. */
const HOLES = [36.5, 63.5]; // A4: 80 mm Lochabstand, mittig

export function PageHoles() {
  return <>{HOLES.map(t => <div key={t} className="absolute pointer-events-none rounded-full" style={{
    left: '3.2%', top: `${t}%`, width: '2.9%', aspectRatio: '1', transform: 'translateY(-50%)', background: 'var(--surface)',
    boxShadow: 'inset 0 3px 6px rgba(0,0,0,.55), 0 0 0 2px rgba(0,0,0,.06)' }} />)}</>;
}

export function BinderSpine({ color }: { color: string }) {
  return <div className="absolute pointer-events-none" style={{ left: -46, top: 0, bottom: 0, width: 46 }}>
    <div className="absolute inset-0 rounded-l-lg" style={{ background: `linear-gradient(90deg, ${color}, color-mix(in srgb, ${color} 70%, #000) 70%, rgba(0,0,0,.35))`, boxShadow: '-4px 0 14px rgba(0,0,0,.35)' }} />
    {HOLES.map(t => <div key={t} className="absolute" style={{ top: `${t}%`, left: 6, width: 46 + 1240 * 0.04, height: 16, transform: 'translateY(-50%)',
      borderRadius: 8, background: 'linear-gradient(#f3f4f6, #9ca3af 55%, #6b7280)', boxShadow: '0 3px 5px rgba(0,0,0,.45)' }} />)}
  </div>;
}
