import StudyLab from '../ui/StudyLab';
import { useLabCompletion } from '../../lib/useLabCompletion';

export default function TurnoverLab() {
  const complete = useLabCompletion('08d-execution-costs');
  return (
    <StudyLab title="换手与成本预算（注：绝对换手 > 200% 对应单调仓周期内多次来回交易或带杠杆账户）" onComplete={complete}
      controls={[
        ['单期毛优势 (bps)', -5, 30, 8],
        ['绝对换手 (%)', 0, 300, 40, 5],
        ['单边成本 (bps)', 0, 50, 10],
      ]}>
      {([a, b, c]) => {
        const cost = b * c / 100;
        const net = a - cost;
        const threshold = b === 0
          ? (a >= 0 ? '零换手（无交易成本拖累）' : '毛优势为负，无可用阈值')
          : a >= 0
            ? `${(100 * a / b).toFixed(2)} bps`
            : '毛优势为负，无可用阈值';
        const scale = Math.max(15, Math.abs(a), cost, Math.abs(net));
        const toW = (v: number) => Math.min(140, (Math.abs(v) / scale) * 140);
        return (
          <>
            10 万元账户成本 {(cost * 10).toFixed(2)} 元 · 净收益 {net.toFixed(2)} bps<br />盈亏平衡单边成本：{threshold}
            <svg viewBox="0 0 360 72" className="mt-3 w-full max-w-md h-20 rounded-lg bg-slate-50/70 dark:bg-[#0b1017] border border-slate-200 dark:border-slate-800 select-none" aria-label="毛优势、换手成本与净收益对比">
              <line x1="180" y1="6" x2="180" y2="66" stroke="#94a3b8" strokeDasharray="3 3" strokeWidth="1" />
              <text x="16" y="20" className="fill-slate-500 text-[8px] font-mono">毛优势</text>
              <rect x={a >= 0 ? 180 : 180 - toW(a)} y="11" width={Math.max(2, toW(a))} height="11" rx="2" fill="#0ea5e9" />
              <text x="16" y="40" className="fill-slate-500 text-[8px] font-mono">总成本</text>
              <rect x={180 - toW(cost)} y="31" width={Math.max(2, toW(cost))} height="11" rx="2" fill="#f59e0b" />
              <text x="16" y="60" className="fill-slate-500 text-[8px] font-mono">净收益</text>
              <rect x={net >= 0 ? 180 : 180 - toW(net)} y="51" width={Math.max(2, toW(net))} height="11" rx="2" fill={net >= 0 ? '#10b981' : '#f43f5e'} />
            </svg>
          </>
        );
      }}
    </StudyLab>
  );
}
