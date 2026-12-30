import { useMemo, useState } from 'react';
import { markLabComplete } from '../../lib/progress';

export default function VolatilityDragLab() {
  const [tab, setTab] = useState<'lev-etf' | 'futures-roll'>('lev-etf');
  const [dailySwing, setDailySwing] = useState<number>(4); // ±% daily oscillation
  const [days, setDays] = useState<number>(120);
  const [monthlyRollPct, setMonthlyRollPct] = useState<number>(1.5); // + = contango cost, - = backwardation yield

  const touch = () => markLabComplete('05b-volatility-drag');

  const levSim = useMemo(() => {
    const up = dailySwing / 100;
    // Exact down return so a 2-day cycle brings 1x spot back to exactly 1.000
    const down = -up / (1 + up);

    const s1: number[] = [100];
    const s2: number[] = [100];
    const s3: number[] = [100];

    for (let d = 1; d <= days; d += 1) {
      const r = d % 2 === 1 ? up : down;
      s1.push(s1[d - 1] * (1 + r));
      s2.push(Math.max(0.5, s2[d - 1] * (1 + 2 * r)));
      s3.push(Math.max(0.5, s3[d - 1] * (1 + 3 * r)));
    }

    return {
      s1,
      s2,
      s3,
      final1: s1[s1.length - 1],
      final2: s2[s2.length - 1],
      final3: s3[s3.length - 1],
    };
  }, [dailySwing, days]);

  const rollSim = useMemo(() => {
    const months = 12;
    const spot: number[] = [100];
    const fut: number[] = [100];
    for (let m = 1; m <= months; m += 1) {
      spot.push(100);
      fut.push(Math.max(10, fut[m - 1] * (1 - monthlyRollPct / 100)));
    }
    return { spot, fut, finalFut: fut[fut.length - 1] };
  }, [monthlyRollPct]);

  const buildPolyline = (series: number[], minV: number, maxV: number) => {
    const step = Math.max(1, Math.floor(series.length / 80));
    const pts: string[] = [];
    for (let i = 0; i < series.length; i += step) {
      const x = 42 + (i / (series.length - 1)) * 468;
      const y = 18 + ((maxV - series[i]) / (maxV - minV)) * 164;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    const lastIdx = series.length - 1;
    const lx = 42 + 468;
    const ly = 18 + ((maxV - series[lastIdx]) / (maxV - minV)) * 164;
    pts.push(`${lx.toFixed(1)},${ly.toFixed(1)}`);
    return pts.join(' ');
  };

  return (
    <div className="my-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1621] p-5 sm:p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-block rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/25 px-2 py-0.5 text-[11px] font-semibold mb-1">
            交互体验台 · 杠杆 ETF 磨损与期货展期模拟器
          </span>
          <h3 className="text-base font-bold text-slate-900 dark:text-white m-0!">
            标的涨跌归零，为什么 3 倍杠杆 ETF 与升水期货却一路亏钱？
          </h3>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => {
              setTab('lev-etf');
              touch();
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer border transition-colors ${
              tab === 'lev-etf'
                ? 'bg-sky-600 text-white border-sky-600'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            实验一：杠杆 ETF 震荡磨损
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('futures-roll');
              touch();
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer border transition-colors ${
              tab === 'futures-roll'
                ? 'bg-sky-600 text-white border-sky-600'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            实验二：期货到期移仓损耗
          </button>
        </div>
      </div>

      {tab === 'lev-etf' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-4">
            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-300 font-medium">
                  标的每日来回震荡幅度（两天回到原点）
                </span>
                <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                  ±{dailySwing}% / 天
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={8}
                step={0.5}
                value={dailySwing}
                onChange={(e) => {
                  setDailySwing(Number(e.target.value));
                  touch();
                }}
                className="w-full accent-rose-500 cursor-pointer"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-300 font-medium">
                  横盘震荡持续交易日
                </span>
                <span className="font-mono font-bold text-sky-600 dark:text-sky-400">
                  {days} 天
                </span>
              </div>
              <input
                type="range"
                min={20}
                max={240}
                step={20}
                value={days}
                onChange={(e) => {
                  setDays(Number(e.target.value));
                  touch();
                }}
                className="w-full accent-sky-600 cursor-pointer"
              />
            </label>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-2">
              <span className="font-bold text-slate-800 dark:text-slate-200">
                初始净值均为 100：三者同期净值走势
              </span>
              <div className="flex flex-wrap gap-3 text-[11px] font-mono">
                <span className="text-emerald-600 dark:text-emerald-400">● 1x 现货</span>
                <span className="text-sky-600 dark:text-sky-400">● 2x 杠杆 ETF</span>
                <span className="text-rose-600 dark:text-rose-400">● 3x 杠杆 ETF</span>
              </div>
            </div>
            <svg viewBox="0 0 530 205" className="w-full h-auto select-none">
              {[100, 75, 50, 25, 0].map((v) => {
                const y = 18 + ((115 - v) / 115) * 164;
                return (
                  <g key={v}>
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
                strokeWidth={2.2}
                points={buildPolyline(levSim.s1, 0, 115)}
              />
              <polyline
                fill="none"
                stroke="#0ea5e9"
                strokeWidth={2.2}
                points={buildPolyline(levSim.s2, 0, 115)}
              />
              <polyline
                fill="none"
                stroke="#f43f5e"
                strokeWidth={2.5}
                points={buildPolyline(levSim.s3, 0, 115)}
              />
            </svg>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-center">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/8 p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">1x 现货最终净值</div>
              <div className="font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                {levSim.final1.toFixed(1)}
              </div>
              <div className="text-[11px] text-slate-500">原地踏步（0.0%）</div>
            </div>
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/8 p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">2x 杠杆 ETF 净值</div>
              <div className="font-mono text-lg font-bold text-sky-600 dark:text-sky-400 mt-0.5">
                {levSim.final2.toFixed(1)}
              </div>
              <div className="text-[11px] text-sky-700 dark:text-sky-300 font-mono">
                净亏 {(levSim.final2 - 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/8 p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">3x 杠杆 ETF 净值</div>
              <div className="font-mono text-lg font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                {levSim.final3.toFixed(1)}
              </div>
              <div className="text-[11px] text-rose-700 dark:text-rose-300 font-mono">
                净亏 {(levSim.final3 - 100).toFixed(1)}%
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-4 space-y-2">
            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-300 font-medium">
                  每月换月时的远月升贴水（正值 = 远月更贵/升水 Contango）
                </span>
                <span
                  className={`font-mono font-bold ${
                    monthlyRollPct > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : monthlyRollPct < 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {monthlyRollPct > 0 ? `+${monthlyRollPct.toFixed(1)}% 升水损耗` : monthlyRollPct < 0 ? `${monthlyRollPct.toFixed(1)}% 贴水展期收益` : '0.0% 平水'}
                </span>
              </div>
              <input
                type="range"
                min={-1.5}
                max={3.0}
                step={0.3}
                value={monthlyRollPct}
                onChange={(e) => {
                  setMonthlyRollPct(Number(e.target.value));
                  touch();
                }}
                className="w-full accent-sky-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>-1.5%（贴水赚展期）</span>
                <span>0%（无损耗）</span>
                <span>+3.0%（深升水巨额损耗）</span>
              </div>
            </label>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-3.5">
            <div className="flex justify-between text-xs mb-2">
              <span className="font-bold text-slate-800 dark:text-slate-200">
                12 个月现货原地不动（100 元）vs 连续换月期货基金净值
              </span>
              <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                年底净值：{rollSim.finalFut.toFixed(1)}（{rollSim.finalFut >= 100 ? '+' : ''}
                {(rollSim.finalFut - 100).toFixed(1)}%）
              </span>
            </div>
            <svg viewBox="0 0 530 205" className="w-full h-auto select-none">
              {[120, 100, 80, 60].map((v) => {
                const y = 18 + ((130 - v) / 80) * 164;
                return (
                  <g key={v}>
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
                strokeWidth={2}
                strokeDasharray="5 4"
                points={buildPolyline(rollSim.spot, 50, 130)}
              />
              <polyline
                fill="none"
                stroke={monthlyRollPct > 0 ? '#f43f5e' : '#0ea5e9'}
                strokeWidth={2.6}
                points={buildPolyline(rollSim.fut, 50, 130)}
              />
            </svg>
          </div>

          <div className="rounded-xl border border-amber-500/30 bg-amber-500/8 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
            <strong>为什么原油/商品期货基金常“跑输油价”？</strong>
            期货合约每月到期必须把便宜的近月合约卖掉、换成更贵的远月合约（升水 Contango），就像每个月被迫高价续租——哪怕一年后油价一分没跌，你的基金净值也可能悄悄蒸发{' '}
            <strong>{Math.max(0, 100 - rollSim.finalFut).toFixed(1)}%</strong>。
          </div>
        </div>
      )}
    </div>
  );
}
