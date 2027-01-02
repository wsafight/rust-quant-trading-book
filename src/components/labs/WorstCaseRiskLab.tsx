import { useId, useMemo, useState, useEffect } from 'react';
import { markLabComplete } from '../../lib/progress';

const UNCERTAIN_SELL = 0;
const MAX_ABS_POS = 10;

export default function WorstCaseRiskLab() {
  const id = useId();
  const [position, setPosition] = useState(4);
  const [activeBuy, setActiveBuy] = useState(3);
  const [activeSell, setActiveSell] = useState(1);
  const [uncertainBuy, setUncertainBuy] = useState(2);
  const [newSide, setNewSide] = useState<'buy' | 'sell'>('buy');
  const [newQty, setNewQty] = useState(3);
  const [enabled, setEnabled] = useState(true);
  const [bookFresh, setBookFresh] = useState(true);
  const [touched, setTouched] = useState(false);

  const resetDefaults = () => {
    setPosition(4);
    setActiveBuy(3);
    setActiveSell(1);
    setUncertainBuy(2);
    setNewSide('buy');
    setNewQty(3);
    setEnabled(true);
    setBookFresh(true);
  };

  const verdict = useMemo(() => {
    const worstLong = position + activeBuy + uncertainBuy;
    const worstShort = position - activeSell - UNCERTAIN_SELL;
    const projected = newSide === 'buy' ? worstLong + newQty : worstShort - newQty;

    // Reduce-only check must verify worst-case exposure won't flip past zero even with same-side open orders
    const strictlyReducing =
      (position > 0 && newSide === 'sell' && worstShort - newQty >= 0) ||
      (position < 0 && newSide === 'buy' && worstLong + newQty <= 0);

    // Follow the 4 runtime gates (+ architectural separation) from Lesson 12 & code/src/risk.rs:
    // Gate 1: Kill Switch blocks all risk-increasing/flipping orders immediately (TradingDisabled);
    // only a strictly reducing order may request the teaching reduce-only lane, which still requires fresh market data.
    if (!enabled) {
      if (!strictlyReducing) {
        return {
          status: 'REJECT',
          plain: '拒绝下单：一键急停开启中，禁止任何新增仓位或可能反手的委托，仅允许严格减仓或撤单。',
          engCode: 'RiskRejectReason::TradingDisabled',
          worstLong,
          worstShort,
          projected,
        };
      }
      if (!bookFresh) {
        return {
          status: 'REJECT',
          plain: '拒绝下单：行情已过期，即使在急停减仓通道下也不允许凭陈旧行情发新单，仅允许撤单。',
          engCode: 'RiskRejectReason::StaleMarketData',
          worstLong,
          worstShort,
          projected,
        };
      }
      return {
        status: 'ALLOW',
        plain: `放行（仅减仓通道）：急停开启但行情新鲜，且最坏敞口 ${projected} 严格向零轴收敛不反手（注：配套最小 Rust 引擎急停时默认全量拒单）。`,
        engCode: 'TeachingReduceOnly / AllowReduceOnly',
        worstLong,
        worstShort,
        projected,
      };
    }
    if (!bookFresh) {
      return {
        status: 'REJECT',
        plain: '拒绝下单：行情已过期，拒绝一切新单，仅放行撤单。',
        engCode: 'RiskRejectReason::StaleMarketData',
        worstLong,
        worstShort,
        projected,
      };
    }
    if (worstLong > MAX_ABS_POS || worstShort < -MAX_ABS_POS) {
      return {
        status: strictlyReducing ? 'ALLOW' : 'REJECT',
        plain: strictlyReducing ? '仅放行严格减仓，不代表原超限已解除。' : '拒绝下单：本单无法保证只减仓、不反手。',
        engCode: strictlyReducing ? 'RiskDecision::Allow' : 'RiskRejectReason::ExistingExposure',
        worstLong, worstShort, projected,
      };
    }
    if (newSide === 'buy' && worstLong + newQty > MAX_ABS_POS) {
      const avail = Math.max(0, MAX_ABS_POS - worstLong);
      return {
        status: avail > 0 ? 'RESIZE' : 'REJECT',
        plain:
          avail > 0
            ? `缩量放行：最坏多头敞口 ${worstLong} 叠加新单会突破 +${MAX_ABS_POS} 上限，自动缩量至最多 ${avail} 份。`
            : `拒绝下单：最坏多头敞口 ${worstLong} 已触及 +${MAX_ABS_POS} 上限，无法再新增买单。`,
        engCode: avail > 0 ? `RiskDecision::Resize { max_qty_lots: ${avail} }` : 'RiskRejectReason::PositionLimit',
        worstLong,
        worstShort,
        projected,
      };
    }
    if (newSide === 'sell' && worstShort - newQty < -MAX_ABS_POS) {
      const avail = Math.max(0, MAX_ABS_POS + worstShort);
      return {
        status: avail > 0 ? 'RESIZE' : 'REJECT',
        plain:
          avail > 0
            ? `缩量放行：最坏空头敞口 ${worstShort} 叠加新单会突破 -${MAX_ABS_POS} 下限，自动缩量至最多 ${avail} 份。`
            : `拒绝下单：最坏空头敞口 ${worstShort} 已触及 -${MAX_ABS_POS} 下限，无法再新增卖单。`,
        engCode: avail > 0 ? `RiskDecision::Resize { max_qty_lots: ${avail} }` : 'RiskRejectReason::PositionLimit',
        worstLong,
        worstShort,
        projected,
      };
    }
    return {
      status: 'ALLOW',
      plain: '放行下单：最坏多空敞口均在硬限额内且行情新鲜。',
      engCode: 'RiskDecision::Allow',
      worstLong,
      worstShort,
      projected,
    };
  }, [position, activeBuy, activeSell, uncertainBuy, newSide, newQty, enabled, bookFresh]);

  useEffect(() => {
    if (touched) markLabComplete('lab-worst-case-risk');
  }, [touched]);

  return (
    <div className="my-8 rounded-2xl border border-amber-500/35 bg-white dark:bg-[#0e1520] shadow-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className={`inline-flex h-2.5 w-2.5 rounded-full ${verdict.status === 'ALLOW' ? 'bg-emerald-500' : verdict.status === 'RESIZE' ? 'bg-amber-500' : 'bg-rose-500'}`} />
          <span className="font-bold text-sm text-slate-900 dark:text-white">
            交互实验室 · 独立硬风控与 worst_long / worst_short 计算器
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => { setEnabled((v) => !v); setTouched(true); }}
            className={`rounded-lg px-2.5 py-1 font-bold cursor-pointer ${enabled ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'}`}
          >
            {enabled ? 'Kill Switch: 正常' : '🚨 Kill Switch: 急停中'}
          </button>
          <button
            type="button"
            onClick={() => { setBookFresh((v) => !v); setTouched(true); }}
            className={`rounded-lg px-2.5 py-1 font-medium cursor-pointer ${bookFresh ? 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200' : 'bg-amber-500 text-slate-950 font-bold'}`}
          >
            {bookFresh ? '行情: 新鲜' : '行情: 陈旧'}
          </button>
          <button
            type="button"
            onClick={resetDefaults}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 font-medium text-slate-600 dark:text-slate-300 hover:border-amber-500/60 cursor-pointer"
          >
            重置默认
          </button>
        </div>
      </div>

      <div className="p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">当前持仓 (position)</span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">{position}</span>
            </div>
            <input type="range" min={-10} max={10} value={position} onChange={(e) => { setPosition(Number(e.target.value)); setTouched(true); }} className="w-full accent-sky-500" />
          </label>
          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">在途买单 (active_buy)</span>
              <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">{activeBuy}</span>
            </div>
            <input type="range" min={0} max={8} value={activeBuy} onChange={(e) => { setActiveBuy(Number(e.target.value)); setTouched(true); }} className="w-full accent-emerald-500" />
          </label>
          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">在途卖单 (active_sell)</span>
              <span className="font-mono font-bold text-rose-500">{activeSell}</span>
            </div>
            <input type="range" min={0} max={8} value={activeSell} onChange={(e) => { setActiveSell(Number(e.target.value)); setTouched(true); }} className="w-full accent-rose-500" />
          </label>
          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">未知买单 (uncertain_buy)</span>
              <span className="font-mono font-bold text-amber-500">{uncertainBuy}</span>
            </div>
            <input type="range" min={0} max={8} value={uncertainBuy} onChange={(e) => { setUncertainBuy(Number(e.target.value)); setTouched(true); }} className="w-full accent-amber-500" />
          </label>
          <div className="block sm:col-span-2">
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor={id} className="text-slate-500">新单数量（份，上限 ±{MAX_ABS_POS}）</label>
              <span className="font-mono font-bold text-emerald-500">{newSide.toUpperCase()} {newQty}</span>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => { setNewSide(newSide === 'buy' ? 'sell' : 'buy'); setTouched(true); }} className="rounded bg-slate-200 dark:bg-slate-800 px-2 py-0.5 font-mono text-xs cursor-pointer">
                切换买卖
              </button>
              <input type="range" min={1} max={8} id={id} value={newQty} onChange={(e) => { setNewQty(Number(e.target.value)); setTouched(true); }} className="flex-1 accent-emerald-500" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <div className="text-[11px] font-sans text-slate-500">worst_long = pos + actB + uncB</div>
            <div className="mt-1 text-lg font-bold text-slate-900 dark:text-white">{verdict.worstLong} / +{MAX_ABS_POS}</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <div className="text-[11px] font-sans text-slate-500">worst_short = pos - actS - uncS（本台 uncS=0）</div>
            <div className="mt-1 text-lg font-bold text-slate-900 dark:text-white">{verdict.worstShort} / -{MAX_ABS_POS}</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <div className="text-[11px] font-sans text-slate-500">新单叠加后最坏敞口</div>
            <div className="mt-1 text-lg font-bold text-amber-500">{verdict.projected}</div>
          </div>
        </div>

        {(verdict.worstLong > MAX_ABS_POS || verdict.worstShort < -MAX_ABS_POS) && (
          <p role="alert" className="font-bold text-rose-600 dark:text-rose-400">已有敞口超限：先撤单、对账，禁止新增风险。</p>
        )}
        <div
          className={`rounded-xl border px-4 py-3 text-xs space-y-1.5 ${
            verdict.status === 'ALLOW'
              ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
              : verdict.status === 'RESIZE'
                ? 'border-amber-500/40 bg-amber-500/12 text-amber-800 dark:text-amber-200'
                : 'border-rose-500/40 bg-rose-500/12 text-rose-700 dark:text-rose-300'
          }`}
        >
          <div className="font-bold">风控安检判定：{verdict.plain}</div>
          <details className="text-[11px] font-mono opacity-80">
            <summary className="cursor-pointer select-none">对应工程枚举代码（可选）</summary>
            <div className="mt-1">{verdict.engCode}</div>
          </details>
        </div>
      </div>
    </div>
  );
}
