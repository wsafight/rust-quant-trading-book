import { useMemo, useState, useEffect } from 'react';
import { markLabComplete } from '../../lib/progress';

// Acklam's rational approximation for the inverse standard normal CDF.
function invNorm(p: number): number {
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const plow = 0.02425;
  const phigh = 1 - plow;
  if (p < plow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p <= phigh) {
    const q = p - 0.5;
    const r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
}

// Expected maximum of N iid standard normals: exact 1/sqrt(pi) at N=2 and the
// Bailey-Borwein-Lopez-de-Prado/Zhu extreme-value approximation for N >= 3.
export function expectedMaxNormal(trials: number): number {
  if (trials <= 1) return 0;
  if (trials === 2) return 1 / Math.sqrt(Math.PI);
  const gamma = 0.5772156649015329;
  return (1 - gamma) * invNorm(1 - 1 / trials) + gamma * invNorm(1 - 1 / (trials * Math.E));
}

export default function OverfittingLab() {
  const [trials, setTrials] = useState(100);
  const [trueEdge, setTrueEdge] = useState(0.2); // true underlying Sharpe
  const [regime, setRegime] = useState<'island' | 'plateau'>('island');
  const [touched, setTouched] = useState(false);

  const metrics = useMemo(() => {
    const expectedMaxZ = expectedMaxNormal(trials);
    const noiseBoost = Math.max(0, expectedMaxZ) * 0.71;
    // In a genuine plateau, neighboring parameter sets are strongly correlated so effective independent trials
    // are much smaller; keep the KPI card and the 5x5 grid peak strictly synchronized.
    const plateauPeak =
      trueEdge <= 0
        ? Math.min(0.32, noiseBoost * 0.14)
        : trueEdge * 1.12 + noiseBoost * 0.18;
    const isBestSharpe = regime === 'plateau' ? plateauPeak : trueEdge + noiseBoost;
    // Smooth shrinkage without a discontinuity at trials = 1 -> 2, and without spurious negative OOS drift
    // when trueEdge = 0 (without explicit transaction costs, pure noise mean-reverts to 0 out-of-sample).
    const islandShrink = 1 / (1 + 0.38 * Math.log(Math.max(1, trials)));
    const oosSharpe =
      regime === 'plateau'
        ? trueEdge * 0.85
        : trueEdge * 0.85 * islandShrink;
    const falseDiscoveryRisk = (1 - Math.pow(0.95, trials)) * 100;

    // 5x5 parameter grid (peak cell always matches isBestSharpe; zero trueEdge never paints a fake green >=0.4)
    const grid = Array.from({ length: 5 }, (_, r) =>
      Array.from({ length: 5 }, (_, c) => {
        const dist = Math.hypot(r - 2, c - 2);
        if (regime === 'plateau') {
          return Number((isBestSharpe - dist * (0.12 + trueEdge * 0.06)).toFixed(2));
        }
        return dist === 0
          ? Number(isBestSharpe.toFixed(2))
          : Number((-0.3 + trueEdge * 0.15 + ((r * 7 + c * 13) % 5) * 0.12).toFixed(2));
      })
    );

    return { isBestSharpe, oosSharpe, falseDiscoveryRisk, grid };
  }, [trials, trueEdge, regime]);

  useEffect(() => {
    if (touched) markLabComplete('lab-overfitting');
  }, [touched]);

  return (
    <div className="my-8 rounded-2xl border border-violet-500/30 bg-white dark:bg-[#0e1520] shadow-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-2.5 w-2.5 rounded-full bg-violet-500" />
          <span className="font-bold text-sm text-slate-900 dark:text-white">
            交互实验室 · 多重检验过拟合与参数高原/孤岛模拟器
          </span>
        </div>
        <div className="flex gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => { setRegime('island'); setTouched(true); }}
            className={`rounded-lg px-2.5 py-1 font-medium cursor-pointer ${regime === 'island' ? 'bg-rose-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}
          >
            参数孤岛（过拟合）
          </button>
          <button
            type="button"
            onClick={() => { setRegime('plateau'); setTouched(true); }}
            className={`rounded-lg px-2.5 py-1 font-medium cursor-pointer ${regime === 'plateau' ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}
          >
            参数高原（稳健）
          </button>
        </div>
      </div>

      <div className="p-5 grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-5">
        <div className="space-y-4">
          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">网格调参尝试次数 (N Trials)</span>
              <span className="font-mono font-bold text-violet-500">{trials} 组参数</span>
            </div>
            <input type="range" min={1} max={500} step={1} value={trials} onChange={(e) => { setTrials(Number(e.target.value)); setTouched(true); }} className="w-full accent-violet-500" />
          </label>

          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">策略真实 Alpha（底噪之上）</span>
              <span className="font-mono font-bold text-emerald-500">Sharpe {trueEdge.toFixed(2)}</span>
            </div>
            <input type="range" min={0} max={1.5} step={0.1} value={trueEdge} onChange={(e) => { setTrueEdge(Number(e.target.value)); setTouched(true); }} className="w-full accent-emerald-500" />
          </label>

          <div className="grid grid-cols-3 gap-2.5 font-mono">
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/8 p-3">
              <div className="text-[11px] font-sans text-slate-500">样本内最优 Sharpe</div>
              <div className="mt-1 text-lg font-bold text-amber-600 dark:text-amber-400">
                {metrics.isBestSharpe.toFixed(2)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
              <div className="text-[11px] font-sans text-slate-500">样本外示意 Sharpe</div>
              <div className={`mt-1 text-lg font-bold ${metrics.oosSharpe > 0.3 ? 'text-emerald-500' : 'text-rose-500'}`}>
                {metrics.oosSharpe.toFixed(2)}
              </div>
            </div>
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/8 p-3">
              <div className="text-[11px] font-sans text-slate-500">全无效且独立时，至少一次误报</div>
              <div className="mt-1 text-lg font-bold text-rose-500">{metrics.falseDiscoveryRisk > 99.99 ? ">99.99" : metrics.falseDiscoveryRisk.toFixed(2)}%</div>
            </div>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed m-0!">
            本台按<strong>2 年样本内回测（年化 Sharpe 标准误 ≈ 0.71）</strong>与正态极值期望演示原理（未计额外交易成本）：<strong>参数孤岛</strong>模拟大量噪声参数中挑出的脆弱窄峰（随试参次数增多样本外向真实 Alpha 收缩衰减，零 Alpha 纯噪声样本外均值回归至 0.00），<strong>参数高原</strong>模拟邻域稳健。把「真实 Alpha」拖到 <strong>0.00</strong>、调参次数拉到 <strong>300 组</strong>，哪怕策略纯属抛硬币，挑出来的“最优参数”样本内夏普也会飙到 <strong>2.0+</strong>！
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0b1017] p-4">
          <div className="text-xs font-semibold text-slate-500 mb-3">
            5×5 参数热力图：{regime === 'plateau' ? (trueEdge <= 0 ? '零 Alpha 邻域整体平淡（无虚假单点尖峰）' : '邻域整体稳定盈利（高原）') : '只有中心单点爆表（孤岛）'}
          </div>
          <div className="grid grid-cols-5 gap-1.5 font-mono text-[11px]">
            {metrics.grid.flat().map((val, idx) => (
              <div
                key={idx}
                className={`rounded-lg py-2.5 text-center font-bold border ${
                  val >= 1.2
                    ? 'bg-emerald-500/25 border-emerald-500/50 text-emerald-700 dark:text-emerald-200'
                    : val >= 0.4
                      ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/12 border-rose-500/25 text-rose-700 dark:text-rose-300'
                }`}
              >
                {val.toFixed(1)}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
