import StudyLab from '../ui/StudyLab';
import { useLabCompletion } from '../../lib/useLabCompletion';

export default function TailStressLab() {
  const complete = useLabCompletion('19c-tail-stress');
  return (
    <StudyLab title="股债共跌压力测试（60% 股 + 40% 债基准篮子）" onComplete={complete}
      controls={[
        ['股票跌幅 (%)', 0, 60, 25],
        ['债券跌幅 (%)', 0, 30, 8],
        ['退出摩擦 (%)', 0, 5, 1, 0.1],
        ['总组合损失上限 (%)', 2, 30, 10, 1],
      ]}>
      {([a, b, c, d]) => {
        const eqLoss = 0.6 * a;
        const bondLoss = 0.4 * b;
        const drop = (eqLoss + bondLoss) / 100;
        const fricLoss = (1 - drop) * c;
        const loss = drop + fricLoss / 100;
        const lossPct = 100 * loss;
        const cap = loss === 0 ? 1 : Math.min(1, (d / 100) / loss);
        const maxBar = Math.max(lossPct, d, 10);
        const toW = (v: number) => (v / maxBar) * 310;
        return (
          <>
            满仓损失 {(100000 * loss).toFixed(2)} 元 · 损失率 {lossPct.toFixed(3)}% · {d}% 预算内风险资产上限 {(cap * 100).toFixed(2)}%
            <svg viewBox="0 0 360 62" className="mt-3 w-full max-w-md h-16 rounded-lg bg-slate-50/70 dark:bg-[#0b1017] border border-slate-200 dark:border-slate-800 select-none" aria-label="股债共跌损失拆解与预算红线">
              <rect x="24" y="18" width={toW(eqLoss)} height="16" fill="#f43f5e" />
              <rect x={24 + toW(eqLoss)} y="18" width={toW(bondLoss)} height="16" fill="#f59e0b" />
              <rect x={24 + toW(eqLoss + bondLoss)} y="18" width={toW(fricLoss)} height="16" fill="#8b5cf6" />
              <line x1={24 + toW(d)} y1="10" x2={24 + toW(d)} y2="42" stroke="#10b981" strokeDasharray="3 2" strokeWidth="1.8" />
              <text x={24 + toW(d)} y="54" textAnchor="middle" className="fill-emerald-600 dark:fill-emerald-400 text-[8px] font-mono">预算上限 {d}%</text>
              <text x="24" y="12" className="fill-slate-400 text-[8px] font-mono">■ 股票 {eqLoss.toFixed(1)}% · ■ 债券 {bondLoss.toFixed(1)}% · ■ 退出摩擦 {fricLoss.toFixed(2)}%</text>
            </svg>
          </>
        );
      }}
    </StudyLab>
  );
}
