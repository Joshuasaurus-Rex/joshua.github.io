import type { Paper } from '../db/schema';
export function PaperBackground({ type }: { type: Paper }) {
  const line = 'rgba(120,130,160,.35)';
  const style: React.CSSProperties =
    type === 'lined' ? { backgroundImage: `linear-gradient(${line} 1px, transparent 1px)`, backgroundSize: '100% 40px', backgroundPosition: '0 80px' }
    : type === 'grid' ? { backgroundImage: `linear-gradient(${line} 1px, transparent 1px), linear-gradient(90deg, ${line} 1px, transparent 1px)`, backgroundSize: '32px 32px' }
    : {};
  return (
    <div className="absolute inset-0" style={style}>
      {type === 'lined' && <div className="absolute top-0 bottom-0 w-px" style={{ left: '12%', background: 'rgba(240,130,130,.55)' }} />}
      {type === 'cornell' && <>
        <div className="absolute top-0 bottom-[18%] left-[28%] w-px" style={{ background: line }} />
        <div className="absolute left-0 right-0 bottom-[18%] h-px" style={{ background: line }} />
        <div className="absolute top-0 left-0 right-0 h-[9%] border-b" style={{ borderColor: line }} />
      </>}
    </div>
  );
}
