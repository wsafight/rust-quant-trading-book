import { useMemo, useState } from 'react';
import { useLabCompletion } from '../../lib/useLabCompletion';

function normPdf(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

function normCdf(x: number): number {
  if (x === 0) return 0.5;
  const ax = Math.abs(x) / Math.sqrt(2);
  const t = 1 / (1 + 0.3275911 * ax);
  const poly = (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t);
  const tail = Math.min(0.5, Math.max(0, 0.5 * poly * Math.exp(-ax * ax)));
  return x < 0 ? tail : 1 - tail;
}

export default function OptionsGreeksLab() {
  const [spot, setSpot] = useState(100);
  const [strike] = useState(100);
  const [ivPct, setIvPct] = useState(45);
  const [daysToExpiry, setDaysToExpiry] = useState(14);
  const [shortPosition, setShortPosition] = useState(true);

  const touch = useLabCompletion('lab-20-options-greeks');

  const bs = useMemo(() => {
    const t = Math.max(0.5, daysToExpiry) / 365;
    const sigma = ivPct / 100;
    const sqrtT = Math.sqrt(t);
    const d1 = (Math.log(spot / strike) + 0.5 * sigma * sigma * t) / (sigma * sqrtT);
    const d2 = d1 - sigma * sqrtT;

    const callPrice = spot * normCdf(d1) - strike * normCdf(d2);
    const delta = normCdf(d1);
    const gamma = normPdf(d1) / (spot * sigma * sqrtT);
    const vega = (spot * normPdf(d1) * sqrtT) / 100; // per 1% IV
    const theta = -(spot * normPdf(d1) * sigma) / (2 * sqrtT) / 365; // per day

    // Compare against initial ATM entry at S=100, IV=45%, DTE=14 (Delta-hedged at entry: delta0 ~= 0.52)
    const t0 = 14 / 365;
    const s0 = 100;
    const sig0 = 0.45;
    const d1_0 = (0.5 * sig0 * sig0 * t0) / (sig0 * Math.sqrt(t0));
    const d2_0 = d1_0 - sig0 * Math.sqrt(t0);
    const entryCall = s0 * normCdf(d1_0) - strike * normCdf(d2_0);
    const entryDelta = normCdf(d1_0);

    const sign = shortPosition ? -1 : 1;
    // Delta-hedged portfolio at entry: sign * (Call(S) - Call(100)) - sign * entryDelta * (S - 100)
    const calcHedgedPnl = (sVal: number) => {
      const d1s = (Math.log(sVal / strike) + 0.5 * sigma * sigma * t) / (sigma * sqrtT);
      const d2s = d1s - sigma * sqrtT;
      const cVal = sVal * normCdf(d1s) - strike * normCdf(d2s);
      return sign * (cVal - entryCall) - sign * entryDelta * (sVal - s0);
    };
    const hedgedPnl = calcHedgedPnl(spot);
    const curvePoints = Array.from({ length: 51 }, (_, idx) => {
      const sVal = 75 + idx;
      return { s: sVal, pnl: calcHedgedPnl(sVal) };
    });

    return {
      callPrice,
      delta: sign * delta,
      netPortfolioDelta: sign * (delta - entryDelta),
      gamma: sign * gamma,
      vega: sign * vega,
      theta: sign * theta,
      hedgedPnl,
      neededHedgeDelta: -sign * (delta - entryDelta),
      curvePoints,
    };
  }, [spot, strike, ivPct, daysToExpiry, shortPosition]);

  const pnlVals = bs.curvePoints.map((p) => p.pnl);
  const pnlMin = Math.min(-2, ...pnlVals);
  const pnlMax = Math.max(2, ...pnlVals);
  const toCurveX = (sVal: number) => 40 + ((sVal - 75) / 50) * 430;
  const toCurveY = (v: number) => 112 - ((v - pnlMin) / Math.max(1, pnlMax - pnlMin)) * 96;
  const curvePath = bs.curvePoints
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toCurveX(p.s).toFixed(1)} ${toCurveY(p.pnl).toFixed(1)}`)
    .join(' ');

  return (
    <div className="my-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1621] p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <div className="text-xs font-mono uppercase tracking-wider text-emerald-600 dark:text-emerald-400 font-semibold">
            交互实验室 · Black-Scholes 希腊字母与 Delta-Gamma 对冲台
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            平值看涨期权（Strike = 100）在开仓时已完成初始 Delta 对冲。拖动标的价格 S，亲眼体验 Short Gamma“涨跌都亏” vs 每天赚 Theta 的权衡。
          </p>
        </div>
        <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden text-xs font-semibold">
          <button
            type="button"
            onClick={() => { setShortPosition(true); touch(); }}
            className={`px-3 py-1.5 cursor-pointer ${shortPosition ? 'bg-rose-500 text-white' : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300'}`}
          >
            Short Call（卖方收 Theta）
          </button>
          <button
            type="button"
            onClick={() => { setShortPosition(false); touch(); }}
            className={`px-3 py-1.5 cursor-pointer ${!shortPosition ? 'bg-emerald-600 text-white' : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300'}`}
          >
            Long Call（买方享 Gamma）
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
        <label className="block rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-600 dark:text-slate-300">标的价格 (Spot S)</span>
            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">${spot}</span>
          </div>
          <input type="range" min={75} max={125} step={1} value={spot} onChange={(e) => { setSpot(Number(e.target.value)); touch(); }} className="w-full accent-emerald-500" />
        </label>

        <label className="block rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-600 dark:text-slate-300">隐含波动率 (IV)</span>
            <span className="font-mono font-bold text-sky-600 dark:text-sky-400">{ivPct}%</span>
          </div>
          <input type="range" min={15} max={100} step={1} value={ivPct} onChange={(e) => { setIvPct(Number(e.target.value)); touch(); }} className="w-full accent-sky-500" />
        </label>

        <label className="block rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-600 dark:text-slate-300">剩余到期天数 (DTE，开仓 14 天)</span>
            <span className="font-mono font-bold text-amber-600 dark:text-amber-400">{daysToExpiry} 天</span>
          </div>
          <input type="range" min={1} max={14} step={1} value={daysToExpiry} onChange={(e) => { setDaysToExpiry(Number(e.target.value)); touch(); }} className="w-full accent-amber-500" />
        </label>
      </div>

      {/* Greeks Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-4">
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3">
          <div className="text-[11px] text-slate-500">期权理论价（1 份标的）</div>
          <div className="mt-1 font-mono text-lg font-bold text-slate-800 dark:text-slate-100">${bs.callPrice.toFixed(2)}</div>
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3">
          <div className="text-[11px] text-slate-500">单腿期权 Delta (Δ)</div>
          <div className="mt-1 font-mono text-lg font-bold text-sky-600 dark:text-sky-400">{bs.delta.toFixed(3)}</div>
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-amber-500/30 p-3">
          <div className="text-[11px] text-slate-500">对冲后组合净 Delta</div>
          <div className="mt-1 font-mono text-lg font-bold text-amber-600 dark:text-amber-400">
            {bs.netPortfolioDelta >= 0 ? `+${bs.netPortfolioDelta.toFixed(3)}` : bs.netPortfolioDelta.toFixed(3)}
          </div>
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3">
          <div className="text-[11px] text-slate-500">Gamma (Γ)</div>
          <div className={`mt-1 font-mono text-lg font-bold ${bs.gamma >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
            {bs.gamma.toFixed(4)}
          </div>
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3" title="瞬时日化偏导斜率（∂V/∂t ÷ 365），临近到期因 1/√T 非线性加速，最后 1 天实际剩余时间价值将全部归零">
          <div className="text-[11px] text-slate-500">Theta (瞬时 Θ/天)</div>
          <div className={`mt-1 font-mono text-lg font-bold ${bs.theta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
            {bs.theta >= 0 ? `+$${bs.theta.toFixed(2)}` : `-$${Math.abs(bs.theta).toFixed(2)}`}
          </div>
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3">
          <div className="text-[11px] text-slate-500">Vega (ν/1%IV)</div>
          <div className={`mt-1 font-mono text-lg font-bold ${bs.vega >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
            {bs.vega >= 0 ? `+$${bs.vega.toFixed(2)}` : `-$${Math.abs(bs.vega).toFixed(2)}`}
          </div>
        </div>
      </div>

      {/* Hedged PnL Convexity Curve */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3 mb-4">
        <div className="flex flex-wrap justify-between gap-2 text-[11px] text-slate-500 mb-1 font-mono">
          <span>
            Delta 初始对冲后组合盈亏曲线（S = $75 ~ $125，{shortPosition ? 'Short Gamma 向下弯曲' : 'Long Gamma 向上微笑'}）
          </span>
          <span>当前 S=${spot} · PnL {bs.hedgedPnl >= 0 ? `+$${bs.hedgedPnl.toFixed(2)}` : `-$${Math.abs(bs.hedgedPnl).toFixed(2)}`}</span>
        </div>
        <svg viewBox="0 0 490 128" className="w-full h-32 select-none">
          <line x1="40" y1={toCurveY(0)} x2="470" y2={toCurveY(0)} stroke="#64748b" strokeDasharray="3 3" strokeOpacity="0.6" />
          <line x1={toCurveX(100)} y1="12" x2={toCurveX(100)} y2="114" stroke="#94a3b8" strokeDasharray="2 3" strokeOpacity="0.5" />
          <text x="34" y={toCurveY(0) + 3} textAnchor="end" className="fill-slate-400 text-[9px] font-mono">$0</text>
          <text x={toCurveX(75)} y="124" textAnchor="middle" className="fill-slate-400 text-[9px] font-mono">$75</text>
          <text x={toCurveX(100)} y="124" textAnchor="middle" className="fill-slate-400 text-[9px] font-mono">K=$100</text>
          <text x={toCurveX(125)} y="124" textAnchor="middle" className="fill-slate-400 text-[9px] font-mono">$125</text>
          <path d={curvePath} fill="none" stroke={shortPosition ? '#f43f5e' : '#10b981'} strokeWidth="2.5" strokeLinejoin="round" />
          <circle cx={toCurveX(spot)} cy={toCurveY(bs.hedgedPnl)} r="4.5" fill={bs.hedgedPnl >= 0 ? '#10b981' : '#f43f5e'} stroke="#fff" strokeWidth="1.5" />
        </svg>
      </div>

      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div>
          <span className="text-slate-500">Delta 初始对冲后的组合净 PnL：</span>
          <strong className={`font-mono text-base ml-1 ${bs.hedgedPnl >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
            {bs.hedgedPnl >= 0 ? `+$${bs.hedgedPnl.toFixed(2)}` : `-$${Math.abs(bs.hedgedPnl).toFixed(2)}`}
          </strong>
        </div>
        <div className="font-mono text-slate-600 dark:text-slate-300">
          需补对冲现货：
          <span className="font-bold text-amber-600 dark:text-amber-400 ml-1">
            {bs.neededHedgeDelta >= 0
              ? `买入 ${bs.neededHedgeDelta.toFixed(2)}`
              : `卖出 ${Math.abs(bs.neededHedgeDelta).toFixed(2)}`} 份标的
          </span>
        </div>
      </div>
    </div>
  );
}
