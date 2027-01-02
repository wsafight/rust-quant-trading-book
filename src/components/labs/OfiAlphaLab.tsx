import { useMemo, useState } from 'react';
import { useLabCompletion } from '../../lib/useLabCompletion';

const PRESET_SCENARIOS: Record<string, { name: string; desc: string; bidAdd: number; bidCancel: number; askAdd: number; askCancel: number; horizonMs: number; feeBps: number }> = {
  buyingPressure: {
    name: '买盘持续加单 + 卖一撤单',
    desc: '典型的多头订单流不平衡（强正 OFI），未来 250ms 上涨概率高',
    bidAdd: 42,
    bidCancel: 5,
    askAdd: 6,
    askCancel: 28,
    horizonMs: 250,
    feeBps: 1.5,
  },
  spoofingFade: {
    name: '入场延迟拉长（剩余 Alpha 衰减）',
    desc: '微观结构 OFI 信号半衰期极短，延迟 2000ms 后才追单，大部分价格冲击早已被抢跑吃光',
    bidAdd: 35,
    bidCancel: 8,
    askAdd: 10,
    askCancel: 20,
    horizonMs: 2000,
    feeBps: 2.0,
  },
  sellCascade: {
    name: '买一撤单 + 卖盘压单',
    desc: '强负 OFI：知情卖盘压境，此时若继续挂买单极易被砸穿',
    bidAdd: 4,
    bidCancel: 38,
    askAdd: 40,
    askCancel: 3,
    horizonMs: 200,
    feeBps: 1.5,
  },
};

export default function OfiAlphaLab() {
  const [bidAdd, setBidAdd] = useState(36);
  const [bidCancel, setBidCancel] = useState(6);
  const [askAdd, setAskAdd] = useState(10);
  const [askCancel, setAskCancel] = useState(22);
  const [horizonMs, setHorizonMs] = useState(250);
  const [feeBps, setFeeBps] = useState(1.5);

  const touch = useLabCompletion('lab-17-ofi-alpha');

  const applyPreset = (key: keyof typeof PRESET_SCENARIOS) => {
    const p = PRESET_SCENARIOS[key];
    setBidAdd(p.bidAdd);
    setBidCancel(p.bidCancel);
    setAskAdd(p.askAdd);
    setAskCancel(p.askCancel);
    setHorizonMs(p.horizonMs);
    setFeeBps(p.feeBps);
    touch();
  };

  const stats = useMemo(() => {
    const deltaBid = bidAdd - bidCancel;
    const deltaAsk = askAdd - askCancel;
    const ofi = deltaBid - deltaAsk;
    const rawActivity = bidAdd + bidCancel + askAdd + askCancel;
    const totalActivity = Math.max(1, rawActivity);
    const normalizedOfi = ofi / totalActivity; // [-1, 1]
    const thinActivity = rawActivity > 0 && rawActivity < 15;

    // Latency decay of remaining captureable edge: arriving late by `horizonMs` misses the initial price impact.
    // IC is a cross-sample statistical property of the signal mechanism at a given latency (does not jump to 0 when a single tick has OFI=0).
    const decay = Math.exp(-horizonMs / 650);
    const windowIc = 0.24 * decay;
    const remainingEdgeBps = normalizedOfi * 9.5 * decay;
    const netEdgeBps = Math.abs(remainingEdgeBps) - feeBps;

    const horizons = [50, 150, 300, 600, 1200, 2500, 4000];
    const decayCurve = horizons.map((ms) => {
      const d = Math.exp(-ms / 650);
      return {
        ms,
        ic: Number((0.24 * d).toFixed(3)),
        edge: Number((Math.abs(normalizedOfi * 9.5 * d) - feeBps).toFixed(2)),
      };
    });

    const signalDir =
      Math.abs(remainingEdgeBps) <= feeBps
        ? 'HOLD（扣费后无正期望）'
        : remainingEdgeBps > 0
          ? 'BUY 信号（买方主动不平衡）'
          : 'SELL / 撤买避险信号（卖方主动不平衡；做空需另计借券或合约成本）';

    const nearestMs = horizons.reduce((best, ms) =>
      Math.abs(ms - horizonMs) < Math.abs(best - horizonMs) ? ms : best,
    );
    const maxAbsEdge = Math.max(2, ...decayCurve.map((pt) => Math.abs(pt.edge)));

    return { deltaBid, deltaAsk, ofi, normalizedOfi, rawActivity, thinActivity, decay, windowIc, expectedMoveBps: remainingEdgeBps, netEdgeBps, decayCurve, nearestMs, maxAbsEdge, signalDir };
  }, [bidAdd, bidCancel, askAdd, askCancel, horizonMs, feeBps]);

  return (
    <div className="my-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1621] p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <div className="text-xs font-mono uppercase tracking-wider text-emerald-600 dark:text-emerald-400 font-semibold">
            交互实验室 · OFI 订单流不平衡与信号衰减台
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            最优买卖价不变时的简化口径：OFI = ΔV_bid − ΔV_ask（价位跳动时须按 Cont–Kukanov–Stoikov 分段全量计入，见正文第 3 节）。拖动盘口增减与入场延迟，观察晚下单几百毫秒后剩余边际 Alpha 如何被市场消化与手续费吞噬。
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(PRESET_SCENARIOS).map(([k, p]) => (
            <button
              key={k}
              type="button"
              onClick={() => applyPreset(k as keyof typeof PRESET_SCENARIOS)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:border-emerald-500/60 cursor-pointer transition-colors"
            >
              {p.name}
            </button>
          ))}
        </div>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-5">
        <label className="block rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-600 dark:text-slate-300">买一新增挂单 (+Bid)</span>
            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">+{bidAdd} 手</span>
          </div>
          <input type="range" min={0} max={60} value={bidAdd} onChange={(e) => { setBidAdd(Number(e.target.value)); touch(); }} className="w-full accent-emerald-500" />
        </label>

        <label className="block rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-600 dark:text-slate-300">买一撤单/被吃 (-Bid)</span>
            <span className="font-mono font-bold text-rose-500">-{bidCancel} 手</span>
          </div>
          <input type="range" min={0} max={60} value={bidCancel} onChange={(e) => { setBidCancel(Number(e.target.value)); touch(); }} className="w-full accent-rose-500" />
        </label>

        <label className="block rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-600 dark:text-slate-300">卖一撤单/被扫 (-Ask)</span>
            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">-{askCancel} 手</span>
          </div>
          <input type="range" min={0} max={60} value={askCancel} onChange={(e) => { setAskCancel(Number(e.target.value)); touch(); }} className="w-full accent-emerald-500" />
        </label>

        <label className="block rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-600 dark:text-slate-300">卖一新增压单 (+Ask)</span>
            <span className="font-mono font-bold text-rose-500">+{askAdd} 手</span>
          </div>
          <input type="range" min={0} max={60} value={askAdd} onChange={(e) => { setAskAdd(Number(e.target.value)); touch(); }} className="w-full accent-rose-500" />
        </label>

        <label className="block rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-600 dark:text-slate-300">入场延迟 (Entry Latency)</span>
            <span className="font-mono font-bold text-sky-600 dark:text-sky-400">{horizonMs} ms</span>
          </div>
          <input type="range" min={50} max={4000} step={50} value={horizonMs} onChange={(e) => { setHorizonMs(Number(e.target.value)); touch(); }} className="w-full accent-sky-500" />
        </label>

        <label className="block rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-600 dark:text-slate-300">双边交易成本 (Fee+Spread)</span>
            <span className="font-mono font-bold text-amber-600 dark:text-amber-400">{feeBps.toFixed(1)} bps</span>
          </div>
          <input type="range" min={0.5} max={6} step={0.5} value={feeBps} onChange={(e) => { setFeeBps(Number(e.target.value)); touch(); }} className="w-full accent-amber-500" />
        </label>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3">
          <div className="text-[11px] text-slate-500">净 OFI（ΔBid - ΔAsk）</div>
          <div className={`mt-1 font-mono text-xl font-bold ${stats.ofi >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
            {stats.ofi >= 0 ? `+${stats.ofi}` : stats.ofi} 手
          </div>
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3">
          <div className="text-[11px] text-slate-500">剩余信号 IC（随延迟衰减）</div>
          <div className="mt-1 font-mono text-xl font-bold text-sky-600 dark:text-sky-400">
            {stats.windowIc.toFixed(3)}
          </div>
          <div className="text-[10px] font-mono text-slate-400">
            活动归一化 OFI {stats.normalizedOfi >= 0 ? '+' : ''}{stats.normalizedOfi.toFixed(2)}
          </div>
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3">
          <div className="text-[11px] text-slate-500">剩余边际收益 vs 成本</div>
          <div className={`mt-1 font-mono text-xl font-bold ${stats.netEdgeBps > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
            {stats.netEdgeBps >= 0 ? `+${stats.netEdgeBps.toFixed(2)}` : stats.netEdgeBps.toFixed(2)} bps
          </div>
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3">
          <div className="text-[11px] text-slate-500">执行裁决</div>
          <div className={`mt-1 text-xs font-bold leading-snug ${stats.netEdgeBps > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
            {stats.signalDir}
          </div>
        </div>
      </div>
      {stats.thinActivity && (
        <div className="mb-4 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
          冷清盘口提示：当前四项合计仅 {stats.rawActivity} 手变动，按总活动量归一化容易将极小挂单放大到 ±1.0；实盘中应改用前后两帧平均顶档深度做分母并叠加最小成交量过滤（见正文第 3 节）。
        </div>
      )}

      {/* Bidirectional Signed Net Edge Decay Bar Chart */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-4">
        <div className="flex items-center justify-between text-xs mb-3">
          <span className="font-semibold text-slate-700 dark:text-slate-200">OFI 信号延迟衰减曲线（不同入场延迟下的剩余扣费净 Edge，零轴上下分明）</span>
          <span className="font-mono text-[11px] text-slate-500">半衰期 ≈ 450ms</span>
        </div>
        <div className="grid grid-cols-7 gap-2">
          {stats.decayCurve.map((pt) => {
            const halfPct = Math.min(100, Math.max(8, (Math.abs(pt.edge) / stats.maxAbsEdge) * 100));
            const profitable = pt.edge > 0;
            const isNear = pt.ms === stats.nearestMs;
            return (
              <div key={pt.ms} className="flex flex-col items-center gap-1">
                <span className={`font-mono text-[10px] ${profitable ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
                  {pt.edge >= 0 ? `+${pt.edge}` : pt.edge}
                </span>
                <div className={`w-full h-24 flex flex-col rounded-md bg-slate-200/40 dark:bg-slate-800/40 p-0.5 ${isNear ? 'ring-2 ring-sky-400' : ''}`}>
                  <div className="flex-1 flex items-end border-b border-slate-400/70 dark:border-slate-500/70">
                    {profitable && (
                      <div
                        className="w-full rounded-t-sm bg-emerald-500/85 transition-all"
                        style={{ height: `${halfPct}%` }}
                      />
                    )}
                  </div>
                  <div className="flex-1 flex items-start">
                    {!profitable && (
                      <div
                        className="w-full rounded-b-sm bg-rose-500/75 transition-all"
                        style={{ height: `${halfPct}%` }}
                      />
                    )}
                  </div>
                </div>
                <span className="font-mono text-[10px] text-slate-500">{pt.ms}ms</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
