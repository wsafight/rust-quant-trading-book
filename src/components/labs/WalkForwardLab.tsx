import { linearScale } from '../../lib/chart';
import StudyLab from '../ui/StudyLab';
import { useLabCompletion } from '../../lib/useLabCompletion';

export default function WalkForwardLab() {
  const complete = useLabCompletion('09b-walk-forward');
  return (
    <StudyLab title="滚动时间窗切分" onComplete={complete}
      controls={[
        ['验证起点 V', 10, 40, 15],
        ['标签跨度 h', 1, 7, 3],
      ]}>
      {([a, b]) => {
        const trainEnd = Math.max(0, a - b - 1);
        const total = a + 4;
        const purgeText = b === 1 ? `排除第 ${a - 1} 日` : `排除 ${a - b}–${a - 1}`;
        const toX = linearScale(1, 1 + total, 16, 356, 1);
        const w = (days: number) => Math.max(0, (days / Math.max(1, total)) * 340);
        return (
          <>
            训练决策日 1–{trainEnd} · {purgeText}（清除重叠标签 Purging） · 验证 {a}–{total}
            <br />
            最后一条训练标签截止第 {a - 1} 日，不触碰第 {a} 日及之后的验证窗口。
            <svg viewBox="0 0 372 64" className="mt-3 w-full max-w-lg h-16 rounded-lg bg-slate-50/70 dark:bg-[#0b1017] border border-slate-200 dark:border-slate-800 select-none" aria-label="滚动验证与清除重叠标签时间轴">
              <rect x={toX(1)} y="18" width={w(trainEnd)} height="20" rx="4" fill="#0d9488" fillOpacity="0.8" />
              <rect x={toX(a - b)} y="18" width={Math.max(4, w(b))} height="20" rx="3" fill="#f59e0b" fillOpacity="0.85" />
              <rect x={toX(a)} y="18" width={w(5)} height="20" rx="4" fill="#6366f1" fillOpacity="0.85" />
              <text x={toX(1) + w(trainEnd) / 2} y="31" textAnchor="middle" className="fill-white text-[9px] font-mono">训练 1–{trainEnd}</text>
              <text x={toX(a) + w(5) / 2} y="31" textAnchor="middle" className="fill-white text-[9px] font-mono">验证</text>
              <text x="16" y="54" className="fill-teal-600 dark:fill-teal-400 text-[8px] font-mono">■ 训练集</text>
              <text x="90" y="54" className="fill-amber-600 dark:fill-amber-400 text-[8px] font-mono">■ Purge 清除带（{b} 日）</text>
              <text x="235" y="54" className="fill-indigo-600 dark:fill-indigo-400 text-[8px] font-mono">■ 样本外验证（{a}–{total}）</text>
            </svg>
            <span className="mt-2 block text-xs text-slate-500 dark:text-slate-400">
              注：单向滚动验证（验证段恒在训练段之后）只需清除重叠标签（Purging）；若采用 K 折交叉验证（测试集可能位于训练集之前），还须在测试集之后追加隔离带（Embargo）阻断后向自相关泄漏。
            </span>
          </>
        );
      }}
    </StudyLab>
  );
}
