import { useMemo, useState, useEffect } from 'react';
import { markLabComplete } from '../../lib/progress';

export default function BacktestModelsLab() {
  const [latencyMs, setLatencyMs] = useState(20);
  const [feeBps, setFeeBps] = useState(2.0);
  const [queueAhead, setQueueAhead] = useState(6);
  const [touched, setTouched] = useState(false);

  const sim = useMemo(() => {
    const steps = 25;
    const touch: number[] = [100];
    const tradeThrough: number[] = [100];
    const l2Queue: number[] = [100];

    for (let i = 1; i <= steps; i++) {
      const wave = Math.sin(i * 0.7) * 0.6;
      // Assume 10 single-sided turns per period so 1 bps fee = 0.10% period drag uniformly across limit-order fill assumptions.
      // Microstructure ordering: Touch (most optimistic) >= L2Queue (interpolates by queue_ahead) >= TradeThrough (most conservative).
      const queueFrac = Math.min(1, queueAhead / 40);
      const feeDrag = feeBps * 0.10;
      const rTouch = 1.65 - feeDrag + wave;
      const rTT = 0.25 - latencyMs * 0.018 - feeDrag + wave * 0.85;
      const rL2Front = 0.85 - latencyMs * 0.018 - feeDrag + wave * 0.92;
      const rL2 = Math.min(rTouch, Math.max(rTT, rL2Front * (1 - queueFrac) + rTT * queueFrac));

      touch.push(touch[i - 1] * (1 + rTouch / 100));
      tradeThrough.push(tradeThrough[i - 1] * (1 + rTT / 100));
      l2Queue.push(l2Queue[i - 1] * (1 + rL2 / 100));
    }

    const cumulative = (arr: number[]) => arr[arr.length - 1] - 100;
    return {
      touch,
      tradeThrough,
      l2Queue,
      returnTouch: cumulative(touch),
      returnTT: cumulative(tradeThrough),
      returnL2: cumulative(l2Queue),
    };
  }, [latencyMs, feeBps, queueAhead]);

  useEffect(() => {
    if (touched) markLabComplete('lab-backtest-models');
  }, [touched]);

  const width = 560;
  const height = 200;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 26;
  const all = [...sim.touch, ...sim.tradeThrough, ...sim.l2Queue];
  const minV = Math.min(...all, 85);
  const maxV = Math.max(...all, 130);
  const x = (i: number) => padL + (i / (sim.touch.length - 1)) * (width - padL - padR);
  const y = (v: number) => padT + ((maxV - v) / Math.max(1, maxV - minV)) * (height - padT - padB);
  const toPath = (arr: number[]) =>
    arr.map((v, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');

  return (
    <div className="my-8 rounded-2xl border border-violet-500/30 bg-white dark:bg-[#0e1520] shadow-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-2.5 w-2.5 rounded-full bg-violet-500" />
          <span className="font-bold text-sm text-slate-900 dark:text-white">
            交互实验室 · 25 个交易周期情景模拟（Touch vs TradeThrough vs L2Queue）
          </span>
        </div>
        <span className="font-mono text-[11px] text-slate-500">合成 25 周期示意 · 假设每周期 10 次单边换手（Touch ≥ L2Queue ≥ TradeThrough）</span>
      </div>

      <div className="p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">往返网络延迟</span>
              <span className="font-mono font-bold text-rose-500">{latencyMs} ms</span>
            </div>
            <input type="range" min={0} max={150} step={5} value={latencyMs} onChange={(e) => { setLatencyMs(Number(e.target.value)); setTouched(true); }} className="w-full accent-rose-500" />
          </label>
          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">单边手续费</span>
              <span className="font-mono font-bold text-amber-500">{feeBps.toFixed(1)} bps</span>
            </div>
            <input type="range" min={0} max={6} step={0.5} value={feeBps} onChange={(e) => { setFeeBps(Number(e.target.value)); setTouched(true); }} className="w-full accent-amber-500" />
          </label>
          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">前方排队量 (queue_ahead)</span>
              <span className="font-mono font-bold text-violet-500">{queueAhead} 手</span>
            </div>
            <input type="range" min={0} max={40} step={2} value={queueAhead} onChange={(e) => { setQueueAhead(Number(e.target.value)); setTouched(true); }} className="w-full accent-violet-500" />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono">
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/8 p-3">
            <div className="text-[11px] font-sans text-emerald-700 dark:text-emerald-300">① Touch（触价即成 · 幻觉）</div>
            <div className="mt-1 text-lg font-bold text-emerald-600 dark:text-emerald-400">
              {sim.returnTouch >= 0 ? '+' : ''}{sim.returnTouch.toFixed(0)}% 区间
            </div>
          </div>
          <div className="rounded-xl border border-sky-500/30 bg-sky-500/8 p-3">
            <div className="text-[11px] font-sans text-sky-700 dark:text-sky-300">② L2Queue（按真实排队位置与延迟成交）</div>
            <div className={`mt-1 text-lg font-bold ${sim.returnL2 >= 0 ? 'text-sky-600 dark:text-sky-400' : 'text-rose-500'}`}>
              {sim.returnL2 >= 0 ? '+' : ''}{sim.returnL2.toFixed(0)}% 区间
            </div>
          </div>
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/8 p-3">
            <div className="text-[11px] font-sans text-rose-700 dark:text-rose-300">③ TradeThrough（必须穿价 · 最保守）</div>
            <div className="mt-1 text-lg font-bold text-rose-600 dark:text-rose-400">
              {sim.returnTT >= 0 ? '+' : ''}{sim.returnTT.toFixed(0)}% 区间
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0b1017] p-3">
          <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" role="img" aria-label="Touch、L2Queue 与 TradeThrough 三种成交模型的收益路径对比图">
            <line x1={padL} x2={width - padR} y1={y(100)} y2={y(100)} stroke="#64748b" strokeDasharray="4 4" strokeWidth={1} />
            <path d={toPath(sim.touch)} fill="none" stroke="#10b981" strokeWidth={2.5} />
            <path d={toPath(sim.l2Queue)} fill="none" stroke="#0ea5e9" strokeWidth={2.75} />
            <path d={toPath(sim.tradeThrough)} fill="none" stroke="#f43f5e" strokeWidth={2.5} />
            <text x={padL - 6} y={y(100) + 3} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">100</text>
          </svg>
        </div>
      </div>
    </div>
  );
}
