import { useMemo, useState } from 'react';
import { useLabCompletion } from '../../lib/useLabCompletion';

type MarketScript = 'chop' | 'breakout-crash' | 'multi-wave';

const SCRIPTS: Array<{ id: MarketScript; label: string; desc: string }> = [
  {
    id: 'chop',
    label: '长期宽幅震荡市',
    desc: '价格在 97~103 区间高频拉锯 60 期：双向均值回归高胜率反复吃差价，趋势策略频繁假突破挨耳光。',
  },
  {
    id: 'breakout-crash',
    label: '先震荡 → 突发单边大崩盘',
    desc: '前 35 期温柔震荡让人放松警惕，第 36 期突然一路暴跌约 -46%：反转策略前面连赢十余笔，却在最后单边接飞刀大幅回撤逾四成；趋势策略前面屡屡小亏，一笔顺势做空反杀暴赚！',
  },
  {
    id: 'multi-wave',
    label: '大牛大熊多轮趋势',
    desc: '先单边暴涨约 +48%，再深度回调约 -34%：双方均按同等 1.0x 上限敞口公平对决，趋势策略吃满两轮大波段，逆势双向均值回归在单边主升浪中屡次摸顶做空大幅回撤。',
  },
];

function generatePrices(script: MarketScript): number[] {
  const n = 60;
  const out: number[] = [100];
  for (let i = 1; i < n; i += 1) {
    let p = 100;
    if (script === 'chop') {
      // High-frequency whipsaw around 100 so 5-bar momentum suffers false breakouts while mean reversion harvests rebounds
      p = 100 + Math.sin(i * 1.45) * 2.2 + Math.cos(i * 2.35) * 1.1;
    } else if (script === 'breakout-crash') {
      if (i < 35) {
        p = 100 + Math.sin(i * 1.45) * 1.8 + Math.cos(i * 2.35) * 0.8;
      } else {
        const k = i - 34;
        p = Math.max(54, 100 - k * 1.85 + Math.sin(k * 0.7) * 0.8);
      }
    } else {
      if (i < 32) {
        p = 100 + i * 1.55 + Math.sin(i * 1.4) * 1.4;
      } else {
        const k = i - 31;
        p = 149 - k * 1.85 + Math.cos(k * 1.3) * 1.3;
      }
    }
    out.push(Number(p.toFixed(2)));
  }
  return out;
}

export default function TrendVsReversionLab() {
  const [script, setScript] = useState<MarketScript>('breakout-crash');
  const touch = useLabCompletion('18b-trend-vs-reversion');

  const sim = useMemo(() => {
    const prices = generatePrices(script);
    const trendNav: number[] = [100];
    const revNav: number[] = [100];

    let trendTradeWins = 0;
    let trendTrades = 0;
    let trendTradeNavStart = 100;
    let revTradeWins = 0;
    let revTrades = 0;
    let revTradeNavStart = 100;
    let prevTrendPos = 0;
    let prevRevPos = 0;

    for (let i = 1; i < prices.length; i += 1) {
      const ret = (prices[i] - prices[i - 1]) / prices[i - 1];

      // Simple 5-bar momentum trend signal (from i-1), charged on turnover only (1.0x exposure cap)
      let trendPos = 0;
      if (i >= 5) {
        const ma = (prices[i - 1] + prices[i - 2] + prices[i - 3] + prices[i - 4] + prices[i - 5]) / 5;
        if (prices[i - 1] > ma * 1.008) trendPos = 1;
        else if (prices[i - 1] < ma * 0.992) trendPos = -1;
      }
      const trendClosed = prevTrendPos !== 0 && Math.sign(trendPos) !== Math.sign(prevTrendPos);
      const tCloseFee = trendClosed ? Math.abs(prevTrendPos) * 0.0005 : 0;
      const tOpenFee = Math.abs(trendPos - (trendClosed ? 0 : prevTrendPos)) * 0.0005;
      if (trendClosed) {
        trendTrades += 1;
        if (trendNav[i - 1] * (1 - tCloseFee) > trendTradeNavStart) trendTradeWins += 1;
      }
      const tAfterClose = trendNav[i - 1] * (1 - tCloseFee);
      if (trendPos !== 0 && Math.sign(trendPos) !== Math.sign(prevTrendPos)) {
        trendTradeNavStart = tAfterClose;
      }
      const tNextNav = Math.max(0.01, tAfterClose * (1 + trendPos * ret - tOpenFee));
      trendNav.push(tNextNav);
      prevTrendPos = trendPos;

      // Mean reversion / grid under the SAME 1.0x exposure cap for apples-to-apples risk comparison
      const winStart = Math.max(0, i - 10);
      let sum = 0;
      for (let j = winStart; j < i; j += 1) sum += prices[j];
      const mean10 = sum / (i - winStart);
      const dev = (prices[i - 1] - mean10) / mean10;
      let revPos = 0;
      if (dev < -0.01) revPos = Math.min(1.0, Math.abs(dev) * 16);
      else if (dev > 0.01) revPos = -Math.min(1.0, dev * 16);
      const revClosed = prevRevPos !== 0 && Math.sign(revPos) !== Math.sign(prevRevPos);
      const rCloseFee = revClosed ? Math.abs(prevRevPos) * 0.0005 : 0;
      const rOpenFee = Math.abs(revPos - (revClosed ? 0 : prevRevPos)) * 0.0005;
      if (revClosed) {
        revTrades += 1;
        if (revNav[i - 1] * (1 - rCloseFee) > revTradeNavStart) revTradeWins += 1;
      }
      const rAfterClose = revNav[i - 1] * (1 - rCloseFee);
      if (revPos !== 0 && Math.sign(revPos) !== Math.sign(prevRevPos)) {
        revTradeNavStart = rAfterClose;
      }
      const rNextNav = Math.max(0.01, rAfterClose * (1 + revPos * ret - rOpenFee));
      revNav.push(rNextNav);
      prevRevPos = revPos;
    }

    // Mark-to-market any open trade at the end of the 60-bar window
    if (prevTrendPos !== 0) {
      trendTrades += 1;
      if (trendNav[trendNav.length - 1] > trendTradeNavStart) trendTradeWins += 1;
    }
    if (prevRevPos !== 0) {
      revTrades += 1;
      if (revNav[revNav.length - 1] > revTradeNavStart) revTradeWins += 1;
    }

    const calcMaxDd = (arr: number[]) => {
      let peak = arr[0];
      let dd = 0;
      for (const v of arr) {
        if (v > peak) peak = v;
        dd = Math.max(dd, ((peak - v) / peak) * 100);
      }
      return dd;
    };

    const allNav = [...trendNav, ...revNav];
    const minNav = Math.floor(Math.min(60, ...allNav) / 10) * 10;
    const maxNav = Math.ceil(Math.max(125, ...allNav) / 10) * 10;
    const minP = Math.floor(Math.min(...prices) - 4);
    const maxP = Math.ceil(Math.max(...prices) + 4);

    return {
      prices,
      trendNav,
      revNav,
      trendFinal: trendNav[trendNav.length - 1],
      revFinal: revNav[revNav.length - 1],
      trendWinRate: trendTrades > 0 ? (trendTradeWins / trendTrades) * 100 : 0,
      revWinRate: revTrades > 0 ? (revTradeWins / revTrades) * 100 : 0,
      trendTrades,
      revTrades,
      trendDd: calcMaxDd(trendNav),
      revDd: calcMaxDd(revNav),
      minNav,
      maxNav,
      minP,
      maxP,
    };
  }, [script]);

  const toLine = (arr: number[], minV: number, maxV: number, top: number, h: number) =>
    arr
      .map((v, idx) => {
        const x = 42 + (idx / (arr.length - 1)) * 470;
        const y = top + ((maxV - v) / Math.max(1, maxV - minV)) * h;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const activeScript = SCRIPTS.find((s) => s.id === script) ?? SCRIPTS[0];

  return (
    <div className="my-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1621] p-5 sm:p-6 shadow-sm space-y-5">
      <div>
        <span className="inline-block rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/25 px-2 py-0.5 text-[11px] font-semibold mb-1">
          交互体验台 · 趋势跟踪（正偏态） vs 均值回归（负偏态）对决
        </span>
        <h3 className="text-base font-bold text-slate-900 dark:text-white m-0!">
          切换 3 种市场剧情：亲眼看「低胜率大赚」与「高胜率暴雷」的宿命反转
        </h3>
      </div>

      {/* Script buttons */}
      <div className="space-y-2">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {SCRIPTS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setScript(s.id);
                touch();
              }}
              className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition-colors cursor-pointer ${
                script === s.id
                  ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 m-0!">{activeScript.desc}</p>
      </div>

      {/* Stacked SVG: Top = Market Price, Bottom = Two Equity Curves */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-800 dark:text-slate-200">
            上图：标的走势 ｜ 下图：两大策略净值（初始 = 100）
          </span>
          <div className="flex flex-wrap gap-3 text-[11px] font-mono">
            <span className="text-slate-500">● 标的价格</span>
            <span className="text-emerald-600 dark:text-emerald-400">● 趋势跟踪（CTA）</span>
            <span className="text-rose-600 dark:text-rose-400">● 双向均值回归（逆势多空）</span>
          </div>
        </div>
        <svg viewBox="0 0 530 250" className="w-full h-auto select-none" role="img" aria-label="标的价格、趋势跟踪与均值回归策略净值对比图">
          {/* Top panel: price */}
          <text x={36} y={24} textAnchor="end" className="fill-slate-400 text-[9px] font-mono">
            {sim.maxP}
          </text>
          <text x={36} y={84} textAnchor="end" className="fill-slate-400 text-[9px] font-mono">
            {sim.minP}
          </text>
          <polyline
            fill="none"
            stroke="#64748b"
            strokeWidth={2}
            points={toLine(sim.prices, sim.minP, sim.maxP, 14, 72)}
          />
          <line
            x1={42}
            y1={98}
            x2={514}
            y2={98}
            stroke="currentColor"
            className="text-slate-300 dark:text-slate-700"
          />

          {/* Bottom panel: nav */}
          {[sim.maxNav, 100, sim.minNav].map((v, i) => {
            const y = 112 + ((sim.maxNav - v) / Math.max(1, sim.maxNav - sim.minNav)) * 120;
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
            points={toLine(sim.trendNav, sim.minNav, sim.maxNav, 112, 120)}
          />
          <polyline
            fill="none"
            stroke="#f43f5e"
            strokeWidth={2.5}
            points={toLine(sim.revNav, sim.minNav, sim.maxNav, 112, 120)}
          />
        </svg>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/8 p-3.5 space-y-1">
          <div className="flex justify-between items-center">
            <span className="font-bold text-emerald-700 dark:text-emerald-300">
              CTA 趋势跟踪（正偏态）
            </span>
            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px]">
              小亏换大赚
            </span>
          </div>
          <div className="font-mono text-base font-bold text-slate-900 dark:text-white">
            净值 {sim.trendFinal.toFixed(1)}（{sim.trendFinal >= 100 ? '+' : ''}
            {(sim.trendFinal - 100).toFixed(1)}%）
          </div>
          <div className="text-slate-600 dark:text-slate-300 font-mono">
            笔数胜率 {sim.trendWinRate.toFixed(0)}%（共 {sim.trendTrades} 笔）· 最大回撤 -{sim.trendDd.toFixed(1)}%
          </div>
        </div>

        <div className="rounded-xl border border-rose-500/30 bg-rose-500/8 p-3.5 space-y-1">
          <div className="flex justify-between items-center">
            <span className="font-bold text-rose-700 dark:text-rose-300">
              双向均值回归（负偏态）
            </span>
            <span className="rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px]">
              平时捡钢镚，怕大单边
            </span>
          </div>
          <div className="font-mono text-base font-bold text-slate-900 dark:text-white">
            净值 {sim.revFinal.toFixed(1)}（{sim.revFinal >= 100 ? '+' : ''}
            {(sim.revFinal - 100).toFixed(1)}%）
          </div>
          <div className="text-slate-600 dark:text-slate-300 font-mono">
            笔数胜率 {sim.revWinRate.toFixed(0)}%（共 {sim.revTrades} 笔）· 最大回撤 -{sim.revDd.toFixed(1)}%
          </div>
        </div>
      </div>
    </div>
  );
}
