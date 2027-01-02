import { useMemo, useState } from 'react';
import { useLabCompletion } from '../../lib/useLabCompletion';

type LiveCase = 'normal-dip' | 'slippage-drift' | 'regime-shift' | 'alpha-dead';

const CASES: Array<{
  id: LiveCase;
  label: string;
  verdict: string;
  verdictClass: string;
  action: string;
  dailyDrift: number; // NAV points per day
  defaultSlippageBps: number;
  signalIc: string;
}> = [
  {
    id: 'normal-dip',
    label: '情景 1：正常运气小回撤',
    verdict: '绿灯：仍在 95% 预期波动带内',
    verdictClass: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200',
    action: '真实日漂移与基准（+0.11）一致、零额外滑点，仅遇到约 −1σ 级别的正常随机回撤。仍应分开核查执行成本和预测信号，不能只凭净值判断。',
    dailyDrift: 0.11,
    defaultSlippageBps: 0,
    signalIc: '正常（IC = 0.06）',
  },
  {
    id: 'slippage-drift',
    label: '情景 2：执行滑点悄悄恶化',
    verdict: '黄灯：假设执行成本增加',
    verdictClass: 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200',
    action: '对比紫色虚线「零额外滑点理论净值」与实盘净值：信号日漂移与基准完全一致（+0.11，IC = 0.06），差距完全来自执行滑点恶化——应降低换手或改用拆单，切勿误杀有效信号。',
    dailyDrift: 0.11,
    defaultSlippageBps: 14,
    signalIc: '正常（IC = 0.06，滑点拖累演示）',
  },
  {
    id: 'regime-shift',
    label: '情景 3：市场天气切换',
    verdict: '橙灯：假设市场环境切换',
    verdictClass: 'border-orange-500/40 bg-orange-500/10 text-orange-900 dark:text-orange-200',
    action: '例如趋势策略遇上长期横盘（漂移由 +0.11 降至 +0.01）。按预案先自动减半仓位控制回撤，核对市场波动率状态，切忌逆势加仓摊平。',
    dailyDrift: 0.01,
    defaultSlippageBps: 0,
    signalIc: '偏弱（IC = 0.01，环境不匹配）',
  },
  {
    id: 'alpha-dead',
    label: '情景 4：Alpha 彻底失效衰减',
    verdict: '红灯：情景假设信号失效',
    verdictClass: 'border-rose-500/45 bg-rose-500/12 text-rose-800 dark:text-rose-200',
    action: '此情景预设信号反转（真实漂移转负至 −0.10）。按演练预案暂停，核对数据和滚动 IC；越界本身不能证明规律消失。',
    dailyDrift: -0.1,
    defaultSlippageBps: 0,
    signalIc: '归零 / 反转（IC = -0.02）',
  },
];

// Smooth teaching realization calibrated to an exact -7.60 cumulative fluctuation (~ -1.03 sigma over 60d at sigma=0.95),
// so true benchmark drift (+0.11/day) with 0 extra slippage naturally exhibits a normal-luck dip to 99.0 inside the 95% band.
const RAW_SMOOTH = Array.from({ length: 60 }, (_, idx) => {
  const t = idx + 1;
  return (Math.sin(t * 1.35) * 0.75 + Math.cos(t * 0.48) * 0.55) * 0.35;
});
const RAW_SMOOTH_SUM = RAW_SMOOTH.reduce((a, b) => a + b, 0);
const SMOOTH_DIP_SHOCKS = RAW_SMOOTH.map((v) => v + (-7.6 - RAW_SMOOTH_SUM) / 60);

// Deterministic standard-normal shocks standardized to exact unit std (preserving >2.2 sigma tail moves) for sigma = 0.95 mode.
const RAW_REALISTIC = Array.from({ length: 60 }, (_, idx) => {
  const u1 = ((Math.sin((idx + 1) * 12.9898) * 43758.5453) % 1 + 1) % 1;
  const u2 = ((Math.sin((idx + 1) * 78.233) * 19341.1234) % 1 + 1) % 1;
  return Math.sqrt(-2 * Math.log(Math.max(1e-4, u1))) * Math.cos(2 * Math.PI * u2);
});
const REALISTIC_MEAN = RAW_REALISTIC.reduce((a, b) => a + b, 0) / RAW_REALISTIC.length;
const REALISTIC_STD = Math.sqrt(
  RAW_REALISTIC.reduce((a, b) => a + (b - REALISTIC_MEAN) ** 2, 0) / RAW_REALISTIC.length,
);
const REALISTIC_SHOCKS = RAW_REALISTIC.map((z) => (z - REALISTIC_MEAN) / REALISTIC_STD);

export default function AlphaDecayMonitorLab() {
  const [liveCase, setLiveCase] = useState<LiveCase>('normal-dip');
  const [extraSlippageBps, setExtraSlippageBps] = useState<number>(0);
  const [realisticNoise, setRealisticNoise] = useState<boolean>(false);

  const touch = useLabCompletion('20b-alpha-decay');
  const active = CASES.find((c) => c.id === liveCase) ?? CASES[0];
  const dynamicSignalIc =
    liveCase === 'slippage-drift'
      ? extraSlippageBps <= 0
        ? '正常（IC = 0.06，当前额外滑点 0 bps；可向右拉高滑点观察执行拖累）'
        : `正常（IC = 0.06，额外滑点 +${extraSlippageBps} bps 持续吞噬净值）`
      : active.signalIc;

  const sim = useMemo(() => {
    const steps = 60; // 60 live trading days (~1 quarter)
    const expMid: number[] = [100];
    const upper95: number[] = [100];
    const lower95: number[] = [100];
    const theoryNav: number[] = [100];
    const liveNav: number[] = [100];

    // Expected backtest (additive NAV points): +0.11 pt/day, daily std 0.95 pt
    const mu = 0.11;
    const sigma = 0.95;

    for (let t = 1; t <= steps; t += 1) {
      const mid = 100 + mu * t;
      const band = 1.96 * sigma * Math.sqrt(t);
      expMid.push(mid);
      upper95.push(mid + band);
      lower95.push(mid - band);

      // Smooth baseline uses an exact -1.03 sigma realization under benchmark drift; realisticNoise switches to unit-std sigma=0.95 shocks.
      const shock = realisticNoise
        ? REALISTIC_SHOCKS[t - 1] * sigma
        : SMOOTH_DIP_SHOCKS[t - 1];
      const slipDrag = (extraSlippageBps / 100) * 1.5; // daily NAV-point drag at 1.5x turnover on base 100
      theoryNav.push(Math.max(60, theoryNav[t - 1] + active.dailyDrift + shock));
      liveNav.push(Math.max(60, liveNav[t - 1] + active.dailyDrift + shock - slipDrag));
    }

    const finalLive = liveNav[steps];
    const finalTheory = theoryNav[steps];
    const finalLower = lower95[steps];
    const breached = finalLive < finalLower;
    const firstBreachIdx = liveNav.findIndex((v, i) => i > 0 && v < lower95[i]);

    const minV = Math.floor(Math.min(72, ...lower95, ...liveNav, ...theoryNav) / 5) * 5;
    const maxV = Math.ceil(Math.max(125, ...upper95, ...liveNav, ...theoryNav) / 5) * 5;

    return { expMid, upper95, lower95, theoryNav, liveNav, finalLive, finalTheory, finalLower, breached, firstBreachIdx, minV, maxV };
  }, [active, extraSlippageBps, realisticNoise]);

  const xy = (idx: number, val: number) => {
    const x = 42 + (idx / (sim.liveNav.length - 1)) * 470;
    const y = 18 + ((sim.maxV - val) / Math.max(1, sim.maxV - sim.minV)) * 168;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  };

  const conePolygon = [
    ...sim.upper95.map((v, i) => xy(i, v)),
    ...[...sim.lower95].reverse().map((v, i) => xy(sim.lower95.length - 1 - i, v)),
  ].join(' ');

  return (
    <div className="my-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1621] p-5 sm:p-6 shadow-sm space-y-5">
      <div>
        <span className="inline-block rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/25 px-2 py-0.5 text-[11px] font-semibold mb-1">
          交互体验台 · 实盘监控锥形带与下线决策台
        </span>
        <h3 className="text-base font-bold text-slate-900 dark:text-white m-0!">
          上线 60 天开始亏钱：怎么区分“运气不好”与“策略彻底报废”？
        </h3>
      </div>

      {/* Case switcher */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        {CASES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              setLiveCase(c.id);
              setExtraSlippageBps(c.defaultSlippageBps);
              touch();
            }}
            className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition-colors cursor-pointer ${
              liveCase === c.id
                ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* Slippage drag slider */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-4">
        <label className="block space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-slate-600 dark:text-slate-300 font-medium">
              实盘比回测多出来的滑点磨损（交易摩擦漂移）
            </span>
            <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
              +{extraSlippageBps} bps / 单位成交额（每日换手 1.5 倍）
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={20}
            step={2}
            value={extraSlippageBps}
            onChange={(e) => {
              setExtraSlippageBps(Number(e.target.value));
              touch();
            }}
            className="w-full accent-amber-500 cursor-pointer"
          />
          <div className="flex justify-between text-[10px] text-slate-400">
            <span>0 bps（完美贴合回测）</span>
            <span>10 bps（明显滑点磨损）</span>
            <span>20 bps（滑点吃光利润）</span>
          </div>
        </label>
      </div>

      {/* Pointwise prediction bands */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-2">
          <span className="font-bold text-slate-800 dark:text-slate-200">
            蓝扇形 = 95% 预测带 ｜ 紫虚线 = 零额外滑点理论（{sim.finalTheory.toFixed(1)}） ｜ 粗线 = 模拟实盘（{sim.finalLive.toFixed(1)}）
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => { setRealisticNoise((v) => !v); touch(); }}
              className={`rounded-md border px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                realisticNoise
                  ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-300'
                  : 'border-slate-300 dark:border-slate-700 text-slate-500'
              }`}
            >
              {realisticNoise ? '波动幅度：真实 σ=0.95' : '切换真实日波 σ=0.95'}
            </button>
            <span className="font-mono text-[11px] text-slate-500">
              信号：{dynamicSignalIc}
            </span>
          </div>
        </div>
        <svg viewBox="0 0 530 205" className="w-full h-auto select-none" role="img" aria-label="策略 Alpha 衰减监控与预测带告警图">
          {[sim.maxV, 100, sim.minV].map((v, i) => {
            const y = 18 + ((sim.maxV - v) / Math.max(1, sim.maxV - sim.minV)) * 168;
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

          {/* 95% prediction band */}
          <polygon points={conePolygon} fill="#0ea5e9" fillOpacity={0.14} />

          {/* Expected median line */}
          <polyline
            fill="none"
            stroke="#0284c7"
            strokeWidth={1.6}
            strokeDasharray="4 4"
            points={sim.expMid.map((v, i) => xy(i, v)).join(' ')}
          />

          {/* Lower alarm threshold */}
          <polyline
            fill="none"
            stroke="#f43f5e"
            strokeWidth={1.4}
            strokeDasharray="3 3"
            points={sim.lower95.map((v, i) => xy(i, v)).join(' ')}
          />

          {/* Zero extra-slippage theoretical ledger */}
          <polyline
            fill="none"
            stroke="#8b5cf6"
            strokeWidth={1.6}
            strokeDasharray="5 3"
            points={sim.theoryNav.map((v, i) => xy(i, v)).join(' ')}
          />

          {/* Live realized curve */}
          <polyline
            fill="none"
            stroke={sim.breached ? '#f43f5e' : '#10b981'}
            strokeWidth={2.8}
            strokeLinejoin="round"
            points={sim.liveNav.map((v, i) => xy(i, v)).join(' ')}
          />
          {sim.firstBreachIdx > 0 && (() => {
            const [cx, cy] = xy(sim.firstBreachIdx, sim.liveNav[sim.firstBreachIdx]).split(',');
            return <circle cx={cx} cy={cy} r={4.5} fill="#f43f5e" stroke="#fff" strokeWidth={1.5} />;
          })()}
        </svg>
      </div>

      {/* Verdict Box */}
      {(() => {
        const zeroSlippageMode = liveCase === 'slippage-drift' && extraSlippageBps <= 0;
        const slippageOnlyBreach =
          extraSlippageBps > 0 && sim.breached && sim.finalTheory >= sim.finalLower;
        const boxClass = zeroSlippageMode
          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
          : slippageOnlyBreach
            ? 'border-amber-500/40 bg-amber-500/12 text-amber-900 dark:text-amber-200'
            : sim.breached
              ? 'border-rose-500/45 bg-rose-500/12 text-rose-900 dark:text-rose-200'
              : active.verdictClass;
        const title = zeroSlippageMode
          ? '绿灯：当前额外滑点 0 bps，实盘与理论账本重合'
          : slippageOnlyBreach
            ? `${liveCase === 'slippage-drift' ? active.verdict : '黄灯：假设执行成本增加导致越界'}（实盘已跌穿下沿，但理论账本 ${sim.finalTheory.toFixed(1)} 仍在预期带内）`
            : sim.breached
              ? '警报：期末模拟净值跌穿 95% 预测带下沿'
              : active.verdict;
        const body = zeroSlippageMode
          ? '当前没有额外执行滑点拖累，实盘净值与零额外滑点理论账本完全重合，信号与执行均处于正常状态；向右拉高滑点可观察执行成本恶化如何独立拖累净值。'
          : slippageOnlyBreach
            ? `先暂停新增风险并核对账本；${liveCase === 'slippage-drift' ? active.action : '零额外滑点理论账本仍在正常预期带内，说明问题优先出在执行成本/滑点漂移而非底层信号消失，请先排查滑点、冲击与换手！'}`
            : sim.breached
              ? '暂停新增风险，先核对账本，再比较信号收益与扣费收益，检查滑点和换手。仅凭一次越界不能判定信号失效。'
              : active.action;
        return (
          <div className={`rounded-xl border px-4 py-3 text-xs leading-relaxed space-y-1 ${boxClass}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
              <span>
                {title}
                {sim.firstBreachIdx > 0 && `（首次触线：第 ${sim.firstBreachIdx} 天）`}
              </span>
              <span className="font-mono">
                60 天模拟 {sim.finalLive.toFixed(1)} vs 警报下沿 {sim.finalLower.toFixed(1)}
              </span>
            </div>
            <p className="m-0!">{body}</p>
          </div>
        );
      })()}
    </div>
  );
}
