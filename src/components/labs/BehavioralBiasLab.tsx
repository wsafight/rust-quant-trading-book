import { useMemo, useState } from 'react';
import { useLabCompletion } from '../../lib/useLabCompletion';

// Deterministic pseudo-random sequence of 60 trade setups with slight positive edge
const TRADE_SEEDS = Array.from({ length: 60 }, (_, i) => {
  const s = Math.sin((i + 1) * 19.37 + 0.7) * 43758.5453;
  return s - Math.floor(s); // 0..1
});

export default function BehavioralBiasLab() {
  const [earlyTakeProfit, setEarlyTakeProfit] = useState<number>(60); // 0% = disciplined +6%, 100% = panic exit at +1.8%
  const [holdLoserBias, setHoldLoserBias] = useState<number>(65); // 0% = disciplined -4%, 100% = refuse stop loss up to -17%
  const [martingaleOn, setMartingaleOn] = useState<boolean>(false);

  const touch = useLabCompletion('07b-behavioral-bias');

  const sim = useMemo(() => {
    const quantCurve: number[] = [100];
    const humanCurve: number[] = [100];

    let quantWins = 0;
    let humanWins = 0;
    let lossStreak = 0;

    // Disciplined quant: 52% target win probability, +6% take profit, -4% stop loss, fixed 25% position weight
    const qWinGain = 0.06;
    const qLossCut = -0.04;

    // Human biases:
    // Early profit taking raises apparent win rate (easier to hit small profit) but slashes reward!
    const hWinGain = 0.06 - (earlyTakeProfit / 100) * 0.042; // down to +1.8%
    const hLossCut = -0.04 - (holdLoserBias / 100) * 0.13; // down to -17%
    // Apparent win rate rises artificially because small profit target hits more often & wide stop hits less often
    const hWinProb = Math.min(0.84, 0.52 + (earlyTakeProfit / 100) * 0.14 + (holdLoserBias / 100) * 0.16);

    for (let i = 0; i < TRADE_SEEDS.length; i += 1) {
      const u = TRADE_SEEDS[i];
      const qPrev = quantCurve[i];
      const qWin = u < 0.52;
      if (qWin) quantWins += 1;
      quantCurve.push(qPrev * (1 + 0.25 * (qWin ? qWinGain : qLossCut)));

      const hPrev = humanCurve[i];
      const hWin = u < hWinProb;
      if (hWin) humanWins += 1;
      // Martingale scales this trade based on prior consecutive losses (no look-ahead into current trade outcome)
      const posMult = martingaleOn ? Math.min(2.8, Math.pow(1.45, lossStreak)) : 1;
      const hRet = 0.25 * posMult * (hWin ? hWinGain : hLossCut);
      humanCurve.push(Math.max(5, hPrev * (1 + hRet)));
      lossStreak = hWin ? 0 : lossStreak + 1;
    }

    const qFinal = quantCurve[quantCurve.length - 1];
    const hFinal = humanCurve[humanCurve.length - 1];
    const allVals = [...quantCurve, ...humanCurve];
    const minV = Math.min(40, Math.floor(Math.min(...allVals) / 10) * 10);
    const maxV = Math.max(130, Math.ceil(Math.max(...allVals) / 10) * 10);

    return {
      quantCurve,
      humanCurve,
      qFinal,
      hFinal,
      qWinRate: (quantWins / TRADE_SEEDS.length) * 100,
      hWinRate: (humanWins / TRADE_SEEDS.length) * 100,
      hWinGainPct: hWinGain * 100,
      hLossCutPct: Math.abs(hLossCut * 100),
      minV,
      maxV,
    };
  }, [earlyTakeProfit, holdLoserBias, martingaleOn]);

  const toPoints = (arr: number[]) =>
    arr
      .map((v, idx) => {
        const x = 42 + (idx / (arr.length - 1)) * 470;
        const y = 18 + ((sim.maxV - v) / (sim.maxV - sim.minV)) * 164;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  return (
    <div className="my-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1621] p-5 sm:p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-block rounded-md bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/25 px-2 py-0.5 text-[11px] font-semibold mb-1">
            交互体验台 · 人性偏差 vs 机械规则 60 局对决
          </span>
          <h3 className="text-base font-bold text-slate-900 dark:text-white m-0!">
            为什么手动交易“胜率高达 70%+”，净值却输给胜率 55% 的冷血程序？
          </h3>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setEarlyTakeProfit(60);
              setHoldLoserBias(65);
              setMartingaleOn(false);
            }}
            className="rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-violet-500/40"
          >
            恢复默认 (60%/65%)
          </button>
          <button
            type="button"
            onClick={() => {
              setMartingaleOn((v) => !v);
              touch();
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer border transition-colors ${
              martingaleOn
                ? 'bg-rose-600 text-white border-rose-600'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            {martingaleOn ? '已开启：连亏递增补仓（1.45^n，封顶 2.8x）' : '+ 开启：连亏递增补仓（赌徒谬误）'}
          </button>
        </div>
      </div>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 m-0!">
        注：本台为参数化教学演示——现实中仅改变止盈/止损宽度在无摩擦随机游走里并不会直接把正期望变负，真正击穿账户的是交易摩擦、单边跳空厚尾、趋势延续与逆势加仓叠加导致的净期望转负。
      </p>

      {/* Bias sliders */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-4">
        <label className="block space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-slate-600 dark:text-slate-300 font-medium">
              怕利润飞走：赚一点就急着落袋（处置效应）
            </span>
            <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
              {earlyTakeProfit}% · +{sim.hWinGainPct.toFixed(1)}% 就跑
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={earlyTakeProfit}
            onChange={(e) => {
              setEarlyTakeProfit(Number(e.target.value));
              touch();
            }}
            className="w-full accent-amber-500 cursor-pointer"
          />
          <div className="flex justify-between text-[10px] text-slate-400">
            <span>0%（守纪 +6% 止盈）</span>
            <span>100%（+1.8% 就吓跑）</span>
          </div>
        </label>

        <label className="block space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-slate-600 dark:text-slate-300 font-medium">
              不甘心割肉：亏钱死扛盼回本（亏损区风险寻求）
            </span>
            <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
              {holdLoserBias}% · 拖到 -{sim.hLossCutPct.toFixed(1)}% 才割
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={holdLoserBias}
            onChange={(e) => {
              setHoldLoserBias(Number(e.target.value));
              touch();
            }}
            className="w-full accent-rose-500 cursor-pointer"
          />
          <div className="flex justify-between text-[10px] text-slate-400">
            <span>0%（守纪 -4% 止损）</span>
            <span>100%（死扛到 -17% 崩溃）</span>
          </div>
        </label>
      </div>

      {/* Dual equity curve */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-2">
          <span className="font-bold text-slate-800 dark:text-slate-200">
            同 60 次交易机会：冷血规则 vs 人性直觉净值曲线
          </span>
          <div className="flex gap-3 text-[11px] font-mono">
            <span className="text-emerald-600 dark:text-emerald-400">● 机械量化规则</span>
            <span className="text-rose-600 dark:text-rose-400">● 人性直觉操作</span>
          </div>
        </div>
        <svg viewBox="0 0 530 205" className="w-full h-auto select-none">
          {[sim.maxV, Math.round((sim.maxV + sim.minV) / 2), 100, sim.minV].map((v, i) => {
            const y = 18 + ((sim.maxV - v) / (sim.maxV - sim.minV)) * 164;
            return (
              <g key={`${v}-${i}`}>
                <line
                  x1={42}
                  y1={y}
                  x2={514}
                  y2={y}
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-800"
                  strokeDasharray={v === 100 ? '0' : '3 3'}
                />
                <text
                  x={36}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 text-[9px] font-mono"
                >
                  {v}
                </text>
              </g>
            );
          })}
          <polyline
            fill="none"
            stroke="#10b981"
            strokeWidth={2.5}
            strokeLinejoin="round"
            points={toPoints(sim.quantCurve)}
          />
          <polyline
            fill="none"
            stroke="#f43f5e"
            strokeWidth={2.5}
            strokeLinejoin="round"
            points={toPoints(sim.humanCurve)}
          />
        </svg>
      </div>

      {/* Comparison cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/8 p-3.5 space-y-1">
          <div className="font-bold text-emerald-700 dark:text-emerald-300">
            冷血量化程序（+6% 止盈 / -4% 止损）
          </div>
          <div className="font-mono text-base font-bold text-slate-900 dark:text-white">
            最终净值 {sim.qFinal.toFixed(1)}（{sim.qFinal >= 100 ? '+' : ''}
            {(sim.qFinal - 100).toFixed(1)}%）
          </div>
          <div className="text-slate-600 dark:text-slate-300">
            胜率只有 <strong>{sim.qWinRate.toFixed(0)}%</strong>，但赢时赚大钱、亏时果断砍，长期稳步向上。
          </div>
        </div>

        <div className="rounded-xl border border-rose-500/30 bg-rose-500/8 p-3.5 space-y-1">
          <div className="font-bold text-rose-700 dark:text-rose-300">
            人性直觉手动操作（+{sim.hWinGainPct.toFixed(1)}% 跑 / -{sim.hLossCutPct.toFixed(1)}% 割）
          </div>
          <div className="font-mono text-base font-bold text-slate-900 dark:text-white">
            最终净值 {sim.hFinal.toFixed(1)}（{sim.hFinal >= 100 ? '+' : ''}
            {(sim.hFinal - 100).toFixed(1)}%）
          </div>
          <div className="text-slate-600 dark:text-slate-300">
            表面胜率高达 <strong>{sim.hWinRate.toFixed(0)}%</strong>（几乎天天小赚很爽），却被几次死扛大亏彻底击穿！
          </div>
        </div>
      </div>
    </div>
  );
}
