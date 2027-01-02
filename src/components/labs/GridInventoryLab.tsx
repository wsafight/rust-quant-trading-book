import StudyLab from '../ui/StudyLab';
import { useLabCompletion } from '../../lib/useLabCompletion';

export default function GridInventoryLab() {
  const complete = useLabCompletion('18d-grid-inventory');
  return (
    <StudyLab title="网格库存压力表（起点 100 元 · 每跌 2 元买 1 份 · 前期配对已实现 +2 元）" onComplete={complete}
      controls={[
        ['终价', 60, 100, 90],
        ['最多持有 (份)', 1, 10, 3],
      ]}>
      {([a, b]) => {
        const n = Math.min(b, Math.floor((100 - a) / 2));
        const cost = n * (99 - n);
        const unrealized = a * n - cost;
        const realized = 2;
        const total = realized + unrealized;
        const scale = Math.max(20, Math.abs(unrealized), Math.abs(total), 10);
        const realW = Math.min(140, (realized / scale) * 140);
        const unrealW = Math.min(140, (Math.abs(unrealized) / scale) * 140);
        return (
          <>
            前期网格已实现 +{realized} 元 · 当前库存 {n} 份（成本 {cost} 元） · 浮动盈亏 {unrealized} 元 · 账户合计 {total} 元
            <svg viewBox="0 0 360 66" className="mt-3 w-full max-w-md h-16 select-none" aria-label="网格已实现收益与浮亏对比图">
              <line x1="180" y1="6" x2="180" y2="58" stroke="#94a3b8" strokeDasharray="3 3" strokeWidth="1" />
              <text x="174" y="21" textAnchor="end" className="fill-slate-500 text-[9px]">已实现</text>
              <rect x="180" y="12" width={Math.max(4, realW)} height="12" rx="3" fill="#10b981" />
              <text x={184 + Math.max(4, realW)} y="21" className="fill-emerald-600 text-[9px] font-mono">+{realized}</text>
              <text x="186" y="45" className="fill-slate-500 text-[9px]">未实现浮盈亏</text>
              {unrealized < 0 ? (
                <>
                  <rect x={180 - Math.max(4, unrealW)} y="36" width={Math.max(4, unrealW)} height="12" rx="3" fill="#f43f5e" />
                  <text x={176 - Math.max(4, unrealW)} y="45" textAnchor="end" className="fill-rose-500 text-[9px] font-mono">{unrealized}</text>
                </>
              ) : (
                <text x="174" y="45" textAnchor="end" className="fill-slate-500 text-[9px] font-mono">0</text>
              )}
            </svg>
          </>
        );
      }}
    </StudyLab>
  );
}
