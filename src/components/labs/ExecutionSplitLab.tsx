import { useMemo, useState, useEffect } from 'react';
import { markLabComplete } from '../../lib/progress';

export default function ExecutionSplitLab() {
  const [parentQty, setParentQty] = useState(120);
  const [slices, setSlices] = useState(6);
  const [driftBps, setDriftBps] = useState(18);
  const [makerRatio, setMakerRatio] = useState(40);
  const [volumeMismatch, setVolumeMismatch] = useState(false);
  const [touched, setTouched] = useState(false);

  const arrivalPrice = 100.0;

  const result = useMemo(() => {
    // 1) Single Market Sweep: immediate market impact, zero timing drift
    const singleImpactBps = 2.5 + 0.22 * parentQty;
    const singleTimingBps = 0;
    const singleTotalBps = singleImpactBps + singleTimingBps;

    // Helper: integer allocation conserving exact sum = total via Largest Remainder Method
    const allocateExact = (total: number, rawWeights: number[]): number[] => {
      const wSum = rawWeights.reduce((a, b) => a + b, 0);
      const exact = rawWeights.map((w) => (total * w) / wSum);
      const floors = exact.map((v) => Math.floor(v));
      let remainder = total - floors.reduce((a, b) => a + b, 0);
      const order = exact
        .map((v, idx) => ({ idx, frac: v - floors[idx] }))
        .sort((a, b) => b.frac - a.frac || a.idx - b.idx);
      for (let i = 0; i < remainder; i += 1) {
        floors[order[i].idx] += 1;
      }
      return floors;
    };

    // 2) TWAP & 3) VWAP (symmetric U-shaped volume profile)
    const equalWeights = Array.from({ length: slices }, () => 1);
    const vwapWeights = Array.from({ length: slices }, (_, i) => {
      const x = slices === 1 ? 0.5 : i / (slices - 1);
      return 1 + 1.4 * Math.pow(2 * x - 1, 2);
    });
    const twapQtys = allocateExact(parentQty, equalWeights);
    const vwapQtys = allocateExact(parentQty, vwapWeights);

    // Slice execution grid on [0, (slices - 1) / slices], consistent with average midpoint (slices - 1) / (2 * slices)
    const slicePlan = vwapWeights.map((_, idx) => {
      const t = slices === 1 ? 0 : idx / slices;
      const px = arrivalPrice * (1 + (driftBps * t) / 10000);
      return { idx: idx + 1, twapQty: twapQtys[idx], vwapQty: vwapQtys[idx], px };
    });

    // Higher passive Maker ratio saves spread/impact, but raises non-fill & chase risk when price drifts away.
    // Almgren-Chriss trade-off: each additional slice adds fixed market recovery time, so timing drift grows O(slices)
    // while temporary slice impact decays O(1 / slices), yielding a genuine interior optimum N*.
    const makerFrac = makerRatio / 100;
    const twapSliceQty = parentQty / slices;
    const permanentImpactBps = 0.04 * parentQty;
    const twapPerSliceImpact = permanentImpactBps + (1 - makerFrac) * (2.5 + 0.18 * twapSliceQty);
    const baseTimingBps = driftBps * 0.06 * (slices - 1);
    // Passive non-fill / adverse-chase penalty grows super-linearly with maker ratio and directional drift
    const makerChasePenaltyBps =
      Math.pow(makerFrac, 2) * (0.45 * Math.abs(driftBps) + 3.2);
    const twapTimingBps = baseTimingBps + makerChasePenaltyBps;
    const twapTotalBps = twapPerSliceImpact + twapTimingBps;

    // Symmetric U-shaped weights execute larger slices in thicker liquidity windows (~22% lower temporary impact);
    // under symmetric U-curve and linear drift, expected timing cost equals TWAP (no artificial timing discount).
    // If the intraday volume curve forecast fails (volumeMismatch), VWAP concentrates slices in thin windows and TWAP wins.
    const vwapImpactFactor = volumeMismatch ? 1.24 : 0.78;
    const vwapImpactBps = permanentImpactBps + (1 - makerFrac) * (2.5 + 0.18 * twapSliceQty) * vwapImpactFactor;
    const vwapTimingBps = baseTimingBps + makerChasePenaltyBps;
    const vwapTotalBps = vwapImpactBps + vwapTimingBps;

    // Actual market volume profile for visual contrast (normal U-shape vs sudden midday surge when volumeMismatch=true)
    const actualMarketWeights = Array.from({ length: slices }, (_, i) => {
      const x = slices === 1 ? 0.5 : i / (slices - 1);
      return volumeMismatch ? 2.4 - 1.4 * Math.pow(2 * x - 1, 2) : 1 + 1.4 * Math.pow(2 * x - 1, 2);
    });
    const actualMarketQtys = allocateExact(parentQty, actualMarketWeights);
    const slicePlanWithMarket = slicePlan.map((s, idx) => ({
      ...s,
      actualMarketQty: actualMarketQtys[idx],
    }));

    const best =
      singleTotalBps <= twapTotalBps && singleTotalBps <= vwapTotalBps
        ? '一次性扫单'
        : vwapTotalBps <= twapTotalBps
          ? 'VWAP 跟量拆单'
          : 'TWAP 均匀拆单';

    return {
      singleImpactBps,
      singleTimingBps,
      singleTotalBps,
      twapPerSliceImpact,
      baseTimingBps,
      makerChasePenaltyBps,
      twapTimingBps,
      twapTotalBps,
      vwapImpactBps,
      vwapTimingBps,
      vwapTotalBps,
      slicePlan: slicePlanWithMarket,
      best,
    };
  }, [parentQty, slices, driftBps, makerRatio, volumeMismatch]);

  useEffect(() => {
    if (touched) markLabComplete('lab-execution-split');
  }, [touched]);

  const maxBar = Math.max(result.singleTotalBps, result.twapTotalBps, result.vwapTotalBps, 1);

  return (
    <div className="my-8 rounded-2xl border border-emerald-500/30 bg-white dark:bg-[#0e1520] shadow-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
          <span className="font-bold text-sm text-slate-900 dark:text-white">
            交互实验室 · 父单拆单执行模拟器（Single vs TWAP vs VWAP）
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setVolumeMismatch((v) => !v);
              setTouched(true);
            }}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold border cursor-pointer transition-colors ${
              volumeMismatch
                ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            {volumeMismatch ? '量曲线失准：已开启（TWAP 更稳）' : '模拟量曲线预测失准'}
          </button>
          <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-300">
            当前最低执行落差（IS）：{result.best}
          </span>
        </div>
      </div>

      <div className="p-5 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">父单总量</span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">{parentQty} 手</span>
            </div>
            <input
              type="range"
              min={20}
              max={240}
              step={10}
              value={parentQty}
              onChange={(e) => { setParentQty(Number(e.target.value)); setTouched(true); }}
              className="w-full accent-emerald-500"
            />
          </label>

          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">拆分批次数</span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">{slices} 批</span>
            </div>
            <input
              type="range"
              min={2}
              max={12}
              step={1}
              value={slices}
              onChange={(e) => { setSlices(Number(e.target.value)); setTouched(true); }}
              className="w-full accent-sky-500"
            />
          </label>

          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">执行期间价格漂移</span>
              <span className="font-mono font-bold text-rose-500">+{driftBps} bps</span>
            </div>
            <input
              type="range"
              min={0}
              max={120}
              step={2}
              value={driftBps}
              onChange={(e) => { setDriftBps(Number(e.target.value)); setTouched(true); }}
              className="w-full accent-rose-500"
            />
          </label>

          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">Maker 被动成交占比</span>
              <span className="font-mono font-bold text-amber-500">{makerRatio}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={80}
              step={5}
              value={makerRatio}
              onChange={(e) => { setMakerRatio(Number(e.target.value)); setTouched(true); }}
              className="w-full accent-amber-500"
            />
          </label>
        </div>

        {/* Implementation Shortfall Comparison */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {[
            {
              name: '一次性市价扫单',
              impact: result.singleImpactBps,
              drift: result.singleTimingBps,
              chase: 0,
              total: result.singleTotalBps,
              tag: result.best === '一次性扫单',
            },
            {
              name: `TWAP（等量 ${slices} 批）`,
              impact: result.twapPerSliceImpact,
              drift: result.baseTimingBps,
              chase: result.makerChasePenaltyBps,
              total: result.twapTotalBps,
              tag: result.best === 'TWAP 均匀拆单',
            },
            {
              name: `VWAP（按流动性加权）`,
              impact: result.vwapImpactBps,
              drift: result.baseTimingBps,
              chase: result.makerChasePenaltyBps,
              total: result.vwapTotalBps,
              tag: result.best === 'VWAP 跟量拆单',
            },
          ].map((item) => (
            <div
              key={item.name}
              className={`rounded-xl border p-4 ${
                item.tag
                  ? 'border-emerald-500/50 bg-emerald-500/8'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50'
              }`}
            >
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-semibold text-slate-900 dark:text-slate-100">{item.name}</span>
                {item.tag && (
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                    最低 IS
                  </span>
                )}
              </div>
              <div className="font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                +{item.total.toFixed(1)} <span className="text-xs font-normal text-slate-500">bps</span>
              </div>
              <div className="mt-2 h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
                <div
                  className="bg-amber-500 h-full transition-all"
                  style={{ width: `${(item.impact / maxBar) * 100}%` }}
                  title="盘口冲击成本"
                />
                <div
                  className="bg-rose-500 h-full transition-all"
                  style={{ width: `${(item.drift / maxBar) * 100}%` }}
                  title="价格时间漂移风险"
                />
                <div
                  className="bg-violet-500 h-full transition-all"
                  style={{ width: `${(item.chase / maxBar) * 100}%` }}
                  title="挂单踏空/逆向惩罚"
                />
              </div>
              <div className="mt-2 flex flex-wrap justify-between gap-1 text-[11px] font-mono text-slate-500">
                <span>冲击 {item.impact.toFixed(1)}</span>
                <span>漂移 {item.drift.toFixed(1)}</span>
                {item.chase > 0 && <span>挂单惩罚 {item.chase.toFixed(1)}</span>}
              </div>
            </div>
          ))}
        </div>

        {/* Slice Distribution Bar */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0b1017] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-500 mb-3">
            <span>
              {volumeMismatch
                ? 'VWAP 计划切片（绿柱）vs 实际市场成交量突发午间爆量（琥珀虚框）——错配导致撞薄盘口'
                : 'VWAP 各时间窗子单切片分配（两端高流动性窗口分配更大容量，与实际市场量吻合）'}
            </span>
          </div>
          <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${slices}, minmax(0, 1fr))` }}>
            {result.slicePlan.map((s) => {
              const maxQ = Math.max(...result.slicePlan.map((x) => Math.max(x.vwapQty, x.actualMarketQty)), 1);
              const hPct = Math.max(18, (s.vwapQty / maxQ) * 100);
              const mPct = Math.max(18, (s.actualMarketQty / maxQ) * 100);
              return (
                <div key={s.idx} className="flex flex-col items-center gap-1">
                  <div className="relative h-16 w-full flex items-end justify-center">
                    {volumeMismatch && (
                      <div
                        className="absolute bottom-0 w-full max-w-[42px] rounded-t-md bg-amber-500/20 border border-dashed border-amber-500/70 transition-all"
                        style={{ height: `${mPct}%` }}
                        title={`实际市场量参考：${s.actualMarketQty}`}
                      />
                    )}
                    <div
                      className="relative z-10 w-full max-w-[30px] rounded-t-md bg-emerald-500/80 border border-emerald-400/50 transition-all"
                      style={{ height: `${hPct}%` }}
                    />
                  </div>
                  <span className="font-mono text-[10px] text-slate-700 dark:text-slate-300">{s.vwapQty}</span>
                  <span className="font-mono text-[9px] text-slate-400">T{s.idx}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
