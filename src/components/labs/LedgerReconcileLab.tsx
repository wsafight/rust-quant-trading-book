import { useState } from 'react';
import { markLabComplete } from '../../lib/progress';

// All balances use 1/10,000 yuan. Only the display price is averaged.
const SCALE = 10_000n;
const initialCash = 100_000n * SCALE;
function money(amount: bigint, digits = 2) {
  const divisor = SCALE / 10n ** BigInt(digits);
  const units = ((amount < 0n ? -amount : amount) + divisor / 2n) / divisor;
  const text = units.toString().padStart(digits + 1, '0');
  return `${amount < 0n ? '-' : ''}${text.slice(0, -digits)}.${text.slice(-digits)}`;
}

const INIT = {
  cash: initialCash,
  position: 0,
  openCost: 0n,
  realizedPnl: 0n,
  feesPaid: 0n,
  seenKeys: [] as string[],
  markPrice: 100,
};

export default function LedgerReconcileLab() {
  const [state, setState] = useState(INIT);
  const [lastNote, setLastNote] = useState('点击下方成交按钮，观察仓位子账的资金守恒恒等式。');
  const [firstFill, setFirstFill] = useState<Parameters<typeof applyFill> | null>(null);

  const applyFill = (key: string, side: 'buy' | 'sell', qty: number, price: number, fee: number) => {
    if (!firstFill) setFirstFill([key, side, qty, price, fee]);
    if (state.seenKeys.includes(key)) {
      if (state.seenKeys.length >= 3) markLabComplete('lab-ledger-reconcile');
      setLastNote(`幂等拦截：ExecutionKey("${key}") 已记账，cash / position / PnL 均保持不变！`);
      return;
    }

    const signedQty = side === 'buy' ? qty : -qty;
    const unitPrice = BigInt(price) * SCALE;
    const cost = BigInt(fee) * SCALE;
    const position = state.position + signedQty;
    const reducing = state.position * signedQty < 0;
    const closing = reducing ? Math.min(Math.abs(state.position), qty) : 0;
    // Round down the allocated cost, carrying the residual into the remaining
    // position. The last close (including a reversal) releases every unit.
    const closedCost = closing ? state.openCost * BigInt(closing) / BigInt(Math.abs(state.position)) : 0n;
    const realizedDelta = BigInt(Math.sign(state.position)) * (unitPrice * BigInt(closing) - closedCost);
    setState({
      ...state,
      cash: state.cash - BigInt(signedQty) * unitPrice - cost,
      position,
      openCost: state.openCost - closedCost + BigInt(qty - closing) * unitPrice,
      realizedPnl: state.realizedPnl + realizedDelta,
      feesPaid: state.feesPaid + cost,
      seenKeys: [...state.seenKeys, key],
    });
    setLastNote(
      `记账成功 [${key}]：${side === 'buy' ? '买入' : '卖出'} ${qty} @ ${price}（手续费 ${fee}），已实现盈亏 ${realizedDelta >= 0n ? '+' : ''}${money(realizedDelta)}`
    );
  };

  const lots = BigInt(Math.abs(state.position));
  const avgCost = lots ? (state.openCost + lots / 2n) / lots : 0n;
  const marketValue = BigInt(state.position) * BigInt(state.markPrice) * SCALE;
  const unrealized = marketValue - BigInt(Math.sign(state.position)) * state.openCost;
  const equityByBook = state.cash + marketValue;
  const equityByPnl = initialCash + state.realizedPnl + unrealized - state.feesPaid;
  const conservationOk = equityByBook === equityByPnl;

  return (
    <div className="my-8 rounded-2xl border border-sky-500/30 bg-white dark:bg-[#0e1520] shadow-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
          <span className="font-bold text-sm text-slate-900 dark:text-white">
            交互实验室 · 成交子账与多空反手对账器
          </span>
        </div>
        <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
          {conservationOk ? '✓ 权益守恒闭环通过' : '✗ 对账失衡'}
        </span>
      </div>

      <div className="p-5 space-y-4">
        <div className="flex flex-wrap gap-2 text-xs font-mono">
          <button
            type="button"
            onClick={() => {
              const k = `fill-${state.seenKeys.length + 1}`;
              applyFill(k, 'buy', 10, 100, 2);
            }}
            className="rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 px-3 py-1.5 text-emerald-700 dark:text-emerald-300 cursor-pointer"
          >
            + 买 10 @ 100 (fee 2)
          </button>
          <button
            type="button"
            className="rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 px-3 py-1.5 text-emerald-700 dark:text-emerald-300 cursor-pointer"
            onClick={() => applyFill(`fill-${state.seenKeys.length + 1}`, 'buy', 10, 102, 2)}
          >
            + 买 10 @ 102 (fee 2)
          </button>
          <button
            type="button"
            onClick={() => {
              const k = `fill-${state.seenKeys.length + 1}`;
              applyFill(k, 'sell', 15, 104, 3);
            }}
            className="rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 px-3 py-1.5 text-rose-700 dark:text-rose-300 cursor-pointer"
          >
            + 卖 15 @ 104 (fee 3)
          </button>
          <button
            type="button"
            disabled={!firstFill}
            onClick={() => firstFill && applyFill(...firstFill)}
            className="rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/35 px-3 py-1.5 text-violet-700 dark:text-violet-300 cursor-pointer"
          >
            ↻ 重放 fill-1（记账三笔后重放完成任务）
          </button>
          <button
            type="button"
            onClick={() => setState((s) => ({ ...s, markPrice: s.markPrice === 100 ? 106 : 100 }))}
            className="rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 px-3 py-1.5 text-sky-700 dark:text-sky-300 cursor-pointer"
          >
            切换 Mark Price ({state.markPrice} → {state.markPrice === 100 ? 106 : 100})
          </button>
          <button
            type="button"
            onClick={() => { setState(INIT); setFirstFill(null); setLastNote('账本已重置'); }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-slate-500 cursor-pointer"
          >
            重置
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <div className="text-[11px] font-sans text-slate-500">现金余额 (Cash)</div>
            <div className="mt-1 text-base font-bold text-slate-900 dark:text-white">¥{money(state.cash, 1)}</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <div className="text-[11px] font-sans text-slate-500">净持仓 / 持仓均价</div>
            <div className="mt-1 text-base font-bold text-slate-900 dark:text-white">
              {state.position} @ {money(avgCost, 2)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <div className="text-[11px] font-sans text-slate-500">已实现 / 未实现 / 累计费</div>
            <div className="mt-1 text-sm font-bold">
              <span className={state.realizedPnl >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                {money(state.realizedPnl, 1)}
              </span>
              <span className="text-slate-400"> / </span>
              <span className={unrealized >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                {money(unrealized, 1)}
              </span>
              <span className="text-slate-400"> / </span>
              <span className="text-amber-600 dark:text-amber-400">
                ¥{money(state.feesPaid, 1)}
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/8 p-3">
            <div className="text-[11px] font-sans text-slate-500">总权益 (Mark={state.markPrice})</div>
            <div className="mt-1 text-base font-bold text-emerald-700 dark:text-emerald-300">
              ¥{money(equityByBook, 1)}
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0b1017] px-4 py-3 text-xs font-mono text-slate-700 dark:text-slate-300 space-y-1">
          <div>权益恒等校验：Cash + Pos × Mark = <strong>{money(equityByBook, 2)}</strong> == Init + Realized + Unrealized − Fees = <strong>{money(equityByPnl, 2)}</strong>（累计费用 Fees = {money(state.feesPaid, 2)}）</div>
          <div className="text-slate-500 font-sans">{lastNote}</div>
        </div>
      </div>
    </div>
  );
}
