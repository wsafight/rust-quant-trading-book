import { useState } from 'react';
import { useLabCompletion } from '../../lib/useLabCompletion';

const K1 = 100;
const K2 = 110;
const S_MIN = 80;
const S_MAX = 130;

export default function CallSpreadLab() {
  const [spot, setSpot] = useState(106);
  const [netDebit, setNetDebit] = useState(3);

  const touch = useLabCompletion('20c-vertical-call-spread');
  const payoffAt = (s: number) => Math.max(0, s - K1) - Math.max(0, s - K2) - netDebit;

  const pnl = payoffAt(spot);
  const breakeven = K1 + netDebit;
  const maxLoss = netDebit;
  const maxGain = K2 - K1 - netDebit;

  // SVG payoff diagram coordinates
  const width = 520;
  const height = 190;
  const padL = 44;
  const padR = 20;
  const padT = 18;
  const padB = 30;
  const yMin = -10;
  const yMax = 10;
  const toX = (s: number) => padL + ((s - S_MIN) / (S_MAX - S_MIN)) * (width - padL - padR);
  const toY = (v: number) => padT + ((yMax - v) / (yMax - yMin)) * (height - padT - padB);

  const keySpots = [S_MIN, K1, K2, S_MAX];
  const linePath = keySpots
    .map((s, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(s).toFixed(1)} ${toY(payoffAt(s)).toFixed(1)}`)
    .join(' ');
  const zeroY = toY(0);

  return (
    <div className="my-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1621] p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-mono uppercase tracking-wider text-rose-600 dark:text-rose-400 font-semibold">
            交互实验室 · 双腿到期损益折线图（买 K₁=100 看涨 + 卖 K₂=110 看涨）
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 m-0!">
            拖动到期标的价格穿过 100、盈亏平衡点与 110 三个拐点，直观看到下方封底、上方封顶的折线结构。
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-bold ${
            pnl > 0
              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              : pnl < 0
                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          到期净损益 {pnl >= 0 ? `+${pnl.toFixed(2)}` : pnl.toFixed(2)}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="block rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-600 dark:text-slate-300">标的到期价 S</span>
            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">{spot}</span>
          </div>
          <input
            type="range"
            min={S_MIN}
            max={S_MAX}
            step={1}
            value={spot}
            onChange={(e) => { setSpot(Number(e.target.value)); touch(); }}
            className="w-full accent-emerald-500"
          />
        </label>
        <label className="block rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-600 dark:text-slate-300">初始净权利金支出</span>
            <span className="font-mono font-bold text-amber-600 dark:text-amber-400">{netDebit.toFixed(1)}</span>
          </div>
          <input
            type="range"
            min={1}
            max={9}
            step={0.5}
            value={netDebit}
            onChange={(e) => { setNetDebit(Number(e.target.value)); touch(); }}
            className="w-full accent-amber-500"
          />
        </label>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0b1017] p-3">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto select-none">
          {/* Y-axis ticks & zero line */}
          {[-10, -5, 0, 5, 10].map((v) => (
            <g key={v}>
              <line
                x1={padL}
                y1={toY(v)}
                x2={width - padR}
                y2={toY(v)}
                stroke="currentColor"
                className={v === 0 ? 'text-slate-400 dark:text-slate-500' : 'text-slate-200 dark:text-slate-800'}
                strokeDasharray={v === 0 ? undefined : '3 3'}
              />
              <text x={padL - 6} y={toY(v) + 3} textAnchor="end" className="fill-slate-400 text-[9px] font-mono">
                {v > 0 ? `+${v}` : v}
              </text>
            </g>
          ))}
          {/* Key strike & breakeven vertical markers (stagger breakeven label above chart when close to K1/K2) */}
          {[
            { s: K1, label: 'K₁=100', top: false },
            { s: breakeven, label: `打平 ${breakeven}`, top: netDebit <= 2.5 || netDebit >= 7.5 },
            { s: K2, label: 'K₂=110', top: false },
          ].map((m) => (
            <g key={m.label}>
              <line
                x1={toX(m.s)}
                y1={padT}
                x2={toX(m.s)}
                y2={height - padB}
                stroke="currentColor"
                className="text-slate-300 dark:text-slate-700"
                strokeDasharray="2 3"
              />
              <text
                x={toX(m.s)}
                y={m.top ? padT - 5 : height - 10}
                textAnchor="middle"
                className={`text-[9px] font-mono ${m.top ? 'fill-amber-600 dark:fill-amber-400 font-semibold' : 'fill-slate-500'}`}
              >
                {m.label}
              </text>
            </g>
          ))}
          {/* Payoff polyline */}
          <path d={linePath} fill="none" stroke="#10b981" strokeWidth={2.75} strokeLinejoin="round" />
          {/* Current spot projection */}
          <line x1={toX(spot)} y1={zeroY} x2={toX(spot)} y2={toY(pnl)} stroke="#f59e0b" strokeDasharray="3 2" />
          <circle cx={toX(spot)} cy={toY(pnl)} r={5} fill={pnl >= 0 ? '#10b981' : '#f43f5e'} stroke="#ffffff" strokeWidth={1.5} />
        </svg>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-xs">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-2.5">
          <div className="font-sans text-[11px] text-slate-500">当前净损益</div>
          <div className={`mt-0.5 text-sm font-bold ${pnl >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
            {pnl >= 0 ? `+${pnl.toFixed(2)}` : pnl.toFixed(2)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-2.5">
          <div className="font-sans text-[11px] text-slate-500">盈亏平衡点</div>
          <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">{breakeven.toFixed(1)}</div>
        </div>
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-2.5">
          <div className="font-sans text-[11px] text-slate-500">到期最大亏损</div>
          <div className="mt-0.5 text-sm font-bold text-rose-500">-{maxLoss.toFixed(1)}</div>
        </div>
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-2.5">
          <div className="font-sans text-[11px] text-slate-500">到期最大收益</div>
          <div className="mt-0.5 text-sm font-bold text-emerald-600 dark:text-emerald-400">+{maxGain.toFixed(1)}</div>
        </div>
      </div>
    </div>
  );
}
