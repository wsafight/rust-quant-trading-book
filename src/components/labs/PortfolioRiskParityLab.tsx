import { useMemo, useState } from 'react';
import { useLabCompletion } from '../../lib/useLabCompletion';

export default function PortfolioRiskParityLab() {
  const [corr, setCorr] = useState(0.15);
  const [volHigh, setVolHigh] = useState(32); // Strategy C high volatility %
  const [crisisMode, setCrisisMode] = useState(false);
  const [tailShock, setTailShock] = useState(false);
  const [asymmetricCorr, setAsymmetricCorr] = useState(false);

  const touch = useLabCompletion('lab-19-portfolio-risk-parity');

  const result = useMemo(() => {
    const effectiveCorr = crisisMode ? 0.92 : corr;
    // 3 strategies: A (MM, vol 8%), B (Arb, vol 12%), C (Trend, vol volHigh%)
    const vols = [0.08, 0.12, volHigh / 100];
    const rets = [0.14, 0.16, 0.24];
    const getRho = (i: number, j: number) => {
      if (i === j) return 1;
      if (!crisisMode && asymmetricCorr) {
        // A and B strongly correlated (0.85), while C is uncorrelated (0.0)
        return (i === 0 && j === 1) || (i === 1 && j === 0) ? 0.85 : 0.0;
      }
      return effectiveCorr;
    };

    const calcPortfolio = (weights: number[]) => {
      let variance = 0;
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) {
          variance += weights[i] * weights[j] * vols[i] * vols[j] * getRho(i, j);
        }
      }
      const vol = Math.sqrt(variance);
      const ret = weights[0] * rets[0] + weights[1] * rets[1] + weights[2] * rets[2];
      const sharpe = vol > 0 ? ret / vol : 0;
      const shockSigma = tailShock ? 2.8 : 1.7;
      const tailDd = vol * shockSigma * 100;
      const rcs = [0, 1, 2].map((i) => {
        let covI = 0;
        for (let j = 0; j < 3; j++) covI += weights[j] * vols[j] * vols[i] * getRho(i, j);
        return variance > 0 ? ((weights[i] * covI) / variance) * 100 : 0;
      });
      return { weights, vol: vol * 100, ret: ret * 100, sharpe, tailDd, rcC: rcs[2], rcs };
    };

    // Solve true Equal Risk Contribution (ERC) by multiplicative fixed-point iteration
    const solveErc = () => {
      let w = [1 / vols[0], 1 / vols[1], 1 / vols[2]];
      let s = w.reduce((a, b) => a + b, 0);
      w = w.map((v) => v / s);
      for (let iter = 0; iter < 60; iter++) {
        const mrc = [0, 1, 2].map((i) => {
          let c = 0;
          for (let j = 0; j < 3; j++) c += w[j] * vols[i] * vols[j] * getRho(i, j);
          return c;
        });
        const totalVar = w.reduce((acc, wi, i) => acc + wi * mrc[i], 0);
        const target = totalVar / 3;
        w = w.map((wi, i) => wi * Math.sqrt(target / Math.max(1e-12, wi * mrc[i])));
        s = w.reduce((a, b) => a + b, 0);
        w = w.map((v) => v / s);
      }
      return calcPortfolio(w);
    };

    const equal = calcPortfolio([1 / 3, 1 / 3, 1 / 3]);
    const invSum = 1 / vols[0] + 1 / vols[1] + 1 / vols[2];
    const invVol = calcPortfolio([1 / vols[0] / invSum, 1 / vols[1] / invSum, 1 / vols[2] / invSum]);
    const trueErc = solveErc();

    return { effectiveCorr, equal, invVol, trueErc };
  }, [corr, volHigh, crisisMode, tailShock, asymmetricCorr]);

  return (
    <div className="my-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1621] p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <div className="text-xs font-mono uppercase tracking-wider text-emerald-600 dark:text-emerald-400 font-semibold">
            交互实验室 · 多策略相关性崩塌与风险平价对比台
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            组合包含：策略 A（低波做市 8%）、策略 B（中波套利 12%）、策略 C（高波趋势 {volHigh}%）。一键模拟危机日相关性飙升至 0.92。
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => { setAsymmetricCorr((v) => !v); setCrisisMode(false); touch(); }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold border cursor-pointer transition-colors ${
              asymmetricCorr && !crisisMode
                ? 'bg-violet-500/15 border-violet-500 text-violet-700 dark:text-violet-300'
                : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-violet-500/60'
            }`}
          >
            {asymmetricCorr && !crisisMode ? '✓ 非对称相关：A/B 抱团 (0.85)，C 独立 (0)' : '检验 IVW ≠ 真 ERC（A/B 相关 0.85）'}
          </button>
          <button
            type="button"
            onClick={() => { setCrisisMode((v) => !v); touch(); }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold border cursor-pointer transition-colors ${
              crisisMode
                ? 'bg-rose-500/15 border-rose-500 text-rose-500'
                : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-rose-500/60'
            }`}
          >
            {crisisMode ? '⚠ 相关性崩塌已开启：ρ = 0.92' : '模拟黑天鹅相关性崩塌 (ρ → 0.92)'}
          </button>
          <button
            type="button"
            onClick={() => { setTailShock((v) => !v); touch(); }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold border cursor-pointer transition-colors ${
              tailShock
                ? 'bg-amber-500/15 border-amber-500 text-amber-700 dark:text-amber-300'
                : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-amber-500/60'
            }`}
          >
            {tailShock ? '✓ 压力倍数：2.8σ 肥尾冲击' : '切换尾部倍数：1.7σ → 2.8σ'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
        <label className="block rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-600 dark:text-slate-300">常态策略间相关系数 (ρ)</span>
            <span className="font-mono font-bold text-sky-600 dark:text-sky-400">
              {!crisisMode && asymmetricCorr ? '已锁定（A/B 0.85, C 0）' : result.effectiveCorr.toFixed(2)}
            </span>
          </div>
          <input
            type="range"
            min={-0.3}
            max={0.95}
            step={0.05}
            disabled={crisisMode || asymmetricCorr}
            value={corr}
            onChange={(e) => { setCorr(Number(e.target.value)); touch(); }}
            className="w-full accent-sky-500 disabled:opacity-40"
          />
        </label>

        <label className="block rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-600 dark:text-slate-300">高波趋势策略 C 年化波动率</span>
            <span className="font-mono font-bold text-amber-600 dark:text-amber-400">{volHigh}%</span>
          </div>
          <input type="range" min={12} max={60} step={2} value={volHigh} onChange={(e) => { setVolHigh(Number(e.target.value)); touch(); }} className="w-full accent-amber-500" />
        </label>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[
          { title: '等权资金分配（1/3, 1/3, 1/3）', data: result.equal, accent: 'rose' },
          {
            title: asymmetricCorr && !crisisMode ? '简单逆波动率（IVW：未计入 A/B 抱团）' : '逆波动率（等相关假设下等价于风险平价）',
            data: result.invVol,
            accent: 'emerald',
          },
          ...(asymmetricCorr && !crisisMode
            ? [{ title: '完整协方差真 ERC（三者严格各占 33.3% 风险）', data: result.trueErc, accent: 'violet' }]
            : []),
        ].map((card) => (
          <div key={card.title} className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-100 mb-3">{card.title}</div>
            <div className="flex gap-2 mb-3 text-[11px] font-mono">
              {['A(做市)', 'B(套利)', 'C(趋势)'].map((name, idx) => (
                <span key={name} className="rounded bg-white dark:bg-slate-800 px-2 py-0.5 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                  {name}: {(card.data.weights[idx] * 100).toFixed(0)}%
                </span>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <div className="text-slate-500 text-[11px]">组合夏普比率</div>
                <div className={`font-mono text-lg font-bold ${card.accent === 'emerald' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-800 dark:text-slate-200'}`}>
                  {card.data.sharpe.toFixed(2)}
                </div>
              </div>
              <div>
                <div className="text-slate-500 text-[11px]">
                  年化波动 / 假设压力损失（{tailShock ? '2.8σ 肥尾系数' : '1.7σ 常态系数'}）
                </div>
                <div className="font-mono text-lg font-bold text-rose-500">
                  {card.data.vol.toFixed(1)}% / -{card.data.tailDd.toFixed(1)}%
                </div>
              </div>
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400">
              高波策略 C 占组合总风险贡献：
              <strong className={`ml-1 font-mono ${card.data.rcC > 60 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}`}>
                {card.data.rcC.toFixed(1)}%
              </strong>
              {asymmetricCorr && !crisisMode && (
                <span className="ml-2 font-mono text-[10px] text-slate-400">
                  (A {card.data.rcs[0].toFixed(1)}% / B {card.data.rcs[1].toFixed(1)}% / C {card.data.rcs[2].toFixed(1)}%)
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
