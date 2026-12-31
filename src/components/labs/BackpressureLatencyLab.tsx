import { useMemo, useState, useEffect } from 'react';
import { markLabComplete } from '../../lib/progress';

type QueuePolicy = 'unbounded' | 'bounded-block' | 'drop-oldest';

const BOUNDED_CAP = 64;
const LATEST_CAP = 16;

export default function BackpressureLatencyLab() {
  const [burstRate, setBurstRate] = useState(4000); // msg/s
  const [consumerRate, setConsumerRate] = useState(2500); // msg/s
  const [policy, setPolicy] = useState<QueuePolicy>('unbounded');
  const [touched, setTouched] = useState(false);

  const stats = useMemo(() => {
    const util = burstRate / consumerRate;
    const serviceMs = 1000 / consumerRate;
    const overload = Math.max(0, burstRate - consumerRate);

    // Continuous M/M/1-style hockey-stick queueing delay without a flat plateau between 96% and 100%
    // Bounded at BOUNDED_CAP service times at exact saturation (util = 1.0) so utilization -> overload transitions monotonically.
    const rawQueueItems = util < 1 ? util / Math.max(1 / (BOUNDED_CAP + 1), 1 - util) : BOUNDED_CAP;
    const subCritQueueItems = Math.min(BOUNDED_CAP, rawQueueItems);
    const hockeyStickMs = subCritQueueItems * serviceMs;

    if (policy === 'unbounded') {
      const subCritBacklog = util >= 0.5 ? Math.max(1, Math.round(subCritQueueItems)) : 0;
      const backlog = overload > 0 ? overload * 3 : subCritBacklog;
      const drainMs = overload > 0 ? (backlog / consumerRate) * 1000 : 0;
      // Transition smoothly from sub-critical M/M/1 queueing (P99 ≈ ln(100) ≈ 4.6x mean wait) to overload fluid drain.
      const p50Ms = serviceMs + (overload > 0 ? Math.max(hockeyStickMs * 0.69, drainMs * 0.5) : hockeyStickMs * 0.69);
      const p99Ms = serviceMs * 2 + (overload > 0 ? Math.max(hockeyStickMs * 4.6, drainMs * 0.99) : hockeyStickMs * 4.6);
      return {
        util,
        backlog,
        localQueueMs: drainMs,
        upstreamQueue: 0,
        p50Ms,
        p99Ms,
        dropped: 0,
        staleAlert: p99Ms > 100 || backlog > 1000,
        note:
          overload > 0
            ? `无界队列积压 ${backlog} 条（持续洪峰将引发内存飙升/OOM），P99 飙升至 ${p99Ms.toFixed(0)} ms，策略正用过期盘口报价！`
            : util >= 0.999
              ? `当前负载率达到 100% 饱和临界点：瞬时排队约 ${backlog} 条，任何微小抖动都会引发队列无界积压，P99 已冲至 ${p99Ms.toFixed(1)} ms！`
              : util >= 0.85
                ? `当前负载率 ${(util * 100).toFixed(0)}% 已逼近 100% 拐点：队列瞬时积压约 ${backlog} 条，排队论「冰球杆效应」已把 P99 顶到 ${p99Ms.toFixed(1)} ms！`
                : '负载尚在安全裕度内，P50 与 P99 均保持在个位数毫秒。',
      };
    }

    if (policy === 'bounded-block') {
      const backlog = overload > 0 ? BOUNDED_CAP : Math.min(BOUNDED_CAP, Math.round(subCritQueueItems));
      const localQueueMs = overload > 0 ? BOUNDED_CAP * serviceMs : hockeyStickMs;
      const totalExcess = overload * 3;
      const upstreamQueue = overload > 0 ? Math.max(0, totalExcess - BOUNDED_CAP) : 0;
      const totalDrainMs = overload > 0 ? (totalExcess / consumerRate) * 1000 : 0;
      // Same end-to-end conservation boundary as unbounded when zero packets are dropped: local bounded queue + upstream socket buffer.
      const p50Ms = serviceMs + (overload > 0 ? Math.max(hockeyStickMs * 0.69, totalDrainMs * 0.5) : localQueueMs * 0.69);
      const p99Ms = serviceMs * 2 + (overload > 0 ? Math.max(hockeyStickMs * 4.6, totalDrainMs * 0.99) : localQueueMs * 4.6);
      return {
        util,
        backlog,
        localQueueMs,
        upstreamQueue,
        p50Ms,
        p99Ms,
        dropped: 0,
        staleAlert: overload > 0 || p99Ms > 50,
        note:
          overload > 0
            ? `进程内队列在 ${BOUNDED_CAP} 条处封顶（本地排空约 ${localQueueMs.toFixed(0)} ms）并反压阻塞上游读线程，内存不会 OOM 也不会丢消息（适合成交回报）；但按端到端边界计入被挡在上游 Socket 缓冲区的 ${upstreamQueue} 条积压后，端到端 P50 约 ${p50Ms.toFixed(0)} ms、P99 达 ${p99Ms.toFixed(0)} ms，行情源可能因读窗打满而踢掉慢消费者。`
            : util >= 0.999
              ? `当前负载率达到 100% 饱和临界点：本地队列已积压至上限 ${BOUNDED_CAP} 条并触顶反压，上游读线程开始被阻塞；任何微小抖动都会把端到端 P99 推向 ${p99Ms.toFixed(0)} ms 的长尾。`
              : util >= 0.85
                ? `负载率 ${(util * 100).toFixed(0)}% 已逼近 100% 拐点，本地队列瞬时积压约 ${backlog} 条，尚未触顶反压。`
                : '有界队列未满，未触发反压阻塞。',
      };
    }

    // Bounded drop-oldest (Latest-Only): strictly conserve netExcess = backlog + dropped under overload.
    // Under sustained overload, the ring stays full at `LATEST_CAP`, so surviving frames consumed at the head wait ~`backlog / burstRate` (P50 ≈ P99).
    const netExcess = overload * 3;
    const backlog = overload > 0 ? Math.min(LATEST_CAP, netExcess) : util >= 0.5 ? Math.min(LATEST_CAP, Math.max(1, Math.round(subCritQueueItems))) : 0;
    const dropped = Math.max(0, netExcess - backlog);
    const oldestFrameAgeMs = overload > 0 ? (backlog / burstRate) * 1000 : (backlog / consumerRate) * 1000;
    const p50Ms = serviceMs + oldestFrameAgeMs * (overload > 0 ? 0.92 : 0.5);
    const p99Ms = serviceMs + oldestFrameAgeMs;
    return {
      util,
      backlog,
      localQueueMs: oldestFrameAgeMs,
      upstreamQueue: 0,
      p50Ms,
      p99Ms,
      dropped,
      staleAlert: false,
      note:
        dropped > 0
          ? `3 秒净超载 ${netExcess} 条：保留最新 ${backlog} 条、丢弃 ${dropped} 条陈旧帧（严格守恒），持续过载时队列恒满，存活帧从入队到消费的等待集中在 ${oldestFrameAgeMs.toFixed(1)} ms 附近（P50 ≈ ${p50Ms.toFixed(1)} ms、P99 稳在 ${p99Ms.toFixed(1)} ms；物理下界 = ${backlog} 条环形槽 / 写入速率 ${burstRate} msg/s + 单帧处理 ${serviceMs.toFixed(2)} ms）。注意：仅 L1 顶档快照可直接覆盖（实盘 L1 conflation 常压至 1 槽把 P50/P99 再压低一个量级）；若为 L2 增量深度流，丢包后必须作废盘口、暂停报价并重拉全量快照（Resync）。`
          : '当前无积压丢帧；丢旧保新策略会在洪峰来临时将队列封顶在 16 条内。',
    };
  }, [burstRate, consumerRate, policy]);

  useEffect(() => {
    if (touched) markLabComplete('lab-backpressure-p99');
  }, [touched]);

  return (
    <div className="my-8 rounded-2xl border border-amber-500/35 bg-white dark:bg-[#0e1520] shadow-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className={`inline-flex h-2.5 w-2.5 rounded-full ${stats.staleAlert ? 'bg-rose-500 animate-ping' : 'bg-emerald-500'}`} />
          <span className="font-bold text-sm text-slate-900 dark:text-white">
            交互实验室 · 行情洪峰背压与 P50 / P99 长尾延迟模拟器
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => { setPolicy('unbounded'); setTouched(true); }}
            className={`rounded-lg px-2.5 py-1 font-medium cursor-pointer ${policy === 'unbounded' ? 'bg-rose-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'}`}
          >
            无界队列（FIFO）
          </button>
          <button
            type="button"
            onClick={() => { setPolicy('bounded-block'); setTouched(true); }}
            className={`rounded-lg px-2.5 py-1 font-medium cursor-pointer ${policy === 'bounded-block' ? 'bg-amber-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'}`}
          >
            有界阻塞（反压）
          </button>
          <button
            type="button"
            onClick={() => { setPolicy('drop-oldest'); setTouched(true); }}
            className={`rounded-lg px-2.5 py-1 font-medium cursor-pointer ${policy === 'drop-oldest' ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'}`}
          >
            丢旧保新（L1 Latest-Only）
          </button>
        </div>
      </div>

      <div className="p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">行情洪峰速率 (3s 突发 · 负载 {(stats.util * 100).toFixed(0)}%)</span>
              <span className="font-mono font-bold text-rose-500">{burstRate} msg/s</span>
            </div>
            <input type="range" min={1000} max={8000} step={50} value={burstRate} onChange={(e) => { setBurstRate(Number(e.target.value)); setTouched(true); }} className="w-full accent-rose-500" />
          </label>
          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">策略线程吞吐上限</span>
              <span className="font-mono font-bold text-emerald-500">{consumerRate} msg/s</span>
            </div>
            <input type="range" min={1000} max={6000} step={250} value={consumerRate} onChange={(e) => { setConsumerRate(Number(e.target.value)); setTouched(true); }} className="w-full accent-emerald-500" />
          </label>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <div className="text-[11px] font-sans text-slate-500">P50 中位延迟</div>
            <div className="mt-1 text-base font-bold text-slate-900 dark:text-white">{stats.p50Ms.toFixed(1)} ms</div>
          </div>
          <div className={`rounded-xl border p-3 ${stats.staleAlert ? 'border-rose-500/40 bg-rose-500/10' : 'border-emerald-500/30 bg-emerald-500/8'}`}>
            <div className="text-[11px] font-sans text-slate-500">P99 尾延迟</div>
            <div className={`mt-1 text-base font-bold ${stats.staleAlert ? 'text-rose-500' : 'text-emerald-500'}`}>
              {stats.p99Ms.toFixed(1)} ms
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <div className="text-[11px] font-sans text-slate-500">
              {policy === 'bounded-block' ? '进程内 / 上游反压积压' : '队列积压量'}
            </div>
            <div className="mt-1 text-base font-bold text-amber-500">
              {policy === 'bounded-block' && stats.upstreamQueue > 0
                ? `${stats.backlog} / +${stats.upstreamQueue} 条`
                : `${stats.backlog} 条`}
            </div>
            {policy === 'bounded-block' && stats.upstreamQueue > 0 && (
              <div className="text-[10px] font-sans text-slate-500 mt-0.5">
                本地排空 ~{stats.localQueueMs.toFixed(0)} ms · 上游有断链风险
              </div>
            )}
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <div className="text-[11px] font-sans text-slate-500">主动丢弃旧快照</div>
            <div className="mt-1 text-base font-bold text-sky-500">{stats.dropped} 条</div>
          </div>
        </div>

        <div className={`rounded-xl border px-4 py-3 text-xs leading-relaxed ${stats.staleAlert ? 'border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-200' : 'border-emerald-500/30 bg-emerald-500/8 text-slate-700 dark:text-slate-200'}`}>
          {stats.note}
        </div>
      </div>
    </div>
  );
}
