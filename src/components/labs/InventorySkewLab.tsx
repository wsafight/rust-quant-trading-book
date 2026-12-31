import { useMemo, useState, useEffect } from 'react';
import { markLabComplete } from '../../lib/progress';

export default function InventorySkewLab() {
  const [inventory, setInventory] = useState(2); // -20 .. +20 (starts non-crossing at q=+2; enters inside ask at q=+4; crosses market bid 99.95 at q >= +5)
  const [sigma, setSigma] = useState(0.6); // volatility
  const [gamma, setGamma] = useState(0.15); // risk aversion
  const [baseHalfSpread, setBaseHalfSpread] = useState(0.15);
  const [touched, setTouched] = useState(false);

  const mid = 100.0;
  const marketBid = 99.95;
  const marketAsk = 100.05;

  const quote = useMemo(() => {
    // Avellaneda-Stoikov inspired reservation price & dynamic spread sharing horizon (T - t) = 1.0
    const horizon = 1.0;
    const skew = inventory * gamma * sigma * sigma * horizon;
    const reservationPrice = mid - skew;
    const dynamicHalfSpread = baseHalfSpread + 0.5 * gamma * sigma * sigma * horizon;
    const rawBid = reservationPrice - dynamicHalfSpread;
    const rawAsk = reservationPrice + dynamicHalfSpread;
    // Quantize to 0.05 tick
    const bid = Math.floor(rawBid * 20) / 20;
    const ask = Math.ceil(rawAsk * 20) / 20;
    const askCrossesBid = ask <= marketBid;
    const bidCrossesAsk = bid >= marketAsk;

    return { skew, reservationPrice, dynamicHalfSpread, bid, ask, askCrossesBid, bidCrossesAsk };
  }, [inventory, sigma, gamma, baseHalfSpread]);

  useEffect(() => {
    if (touched) markLabComplete('lab-inventory-skew');
  }, [touched]);

  // Dynamically scale axis around Mid and active Bid/Ask so extreme inventory never piles labels at 2% edge
  const span = Math.max(2.0, Math.abs(quote.bid - mid) + 0.6, Math.abs(quote.ask - mid) + 0.6);
  const minP = mid - span;
  const maxP = mid + span;
  const pct = (p: number) => Math.max(6, Math.min(94, ((p - minP) / (maxP - minP)) * 100));

  return (
    <div className="my-8 rounded-2xl border border-violet-500/30 bg-white dark:bg-[#0e1520] shadow-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-2.5 w-2.5 rounded-full bg-violet-500" />
          <span className="font-bold text-sm text-slate-900 dark:text-white">
            交互实验室 · Avellaneda-Stoikov 库存偏斜报价控制台（Mid = 100.00）
          </span>
        </div>
        <span className="font-mono text-xs text-slate-500">
          库存 q = <strong className={inventory > 0 ? 'text-emerald-500' : inventory < 0 ? 'text-rose-500' : ''}>{inventory > 0 ? `+${inventory}` : inventory}</strong>
        </span>
      </div>

      <div className="p-5 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">当前库存 (q)</span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">{inventory > 0 ? `+${inventory}` : inventory} 手</span>
            </div>
            <input type="range" min={-20} max={20} step={1} value={inventory} onChange={(e) => { setInventory(Number(e.target.value)); setTouched(true); }} className="w-full accent-emerald-500" />
          </label>
          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">价格波动率 σ (元/√时间)</span>
              <span className="font-mono font-bold text-amber-500">{sigma.toFixed(2)}</span>
            </div>
            <input type="range" min={0.2} max={1.5} step={0.05} value={sigma} onChange={(e) => { setSigma(Number(e.target.value)); setTouched(true); }} className="w-full accent-amber-500" />
          </label>
          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">风险厌恶系数 (γ)</span>
              <span className="font-mono font-bold text-violet-500">{gamma.toFixed(2)}</span>
            </div>
            <input type="range" min={0.05} max={1.0} step={0.05} value={gamma} onChange={(e) => { setGamma(Number(e.target.value)); setTouched(true); }} className="w-full accent-violet-500" />
          </label>
          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">基础半价差</span>
              <span className="font-mono font-bold text-sky-500">{baseHalfSpread.toFixed(2)} 元</span>
            </div>
            <input type="range" min={0.05} max={0.5} step={0.05} value={baseHalfSpread} onChange={(e) => { setBaseHalfSpread(Number(e.target.value)); setTouched(true); }} className="w-full accent-sky-500" />
          </label>
        </div>

        {/* Visual Price Axis (staggered Bid/Ask rows prevent label collision under extreme inventory) */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0b1017] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            <span className="rounded bg-emerald-600 px-2 py-0.5 font-bold text-white">Bid {quote.bid.toFixed(2)}</span>
            <span className="font-bold text-violet-600 dark:text-violet-400">保留价 r = {quote.reservationPrice.toFixed(2)}</span>
            <span className="text-slate-500">市场盘口 [99.95 / 100.05]</span>
            <span className="rounded bg-rose-600 px-2 py-0.5 font-bold text-white">Ask {quote.ask.toFixed(2)}</span>
          </div>
          <div className="relative h-11">
            <div className="absolute left-0 right-0 top-5 h-1 rounded-full bg-slate-300 dark:bg-slate-800" />
            {/* Market BBO reference band [99.95, 100.05] */}
            <div
              className="absolute top-3 h-5 rounded bg-slate-400/25 border border-slate-400/60"
              style={{
                left: `${pct(marketBid)}%`,
                width: `${Math.max(1.2, pct(marketAsk) - pct(marketBid))}%`,
              }}
              title="市场最优买卖盘 [99.95, 100.05]"
            />
            {/* Mid marker */}
            <div className="absolute top-2 -translate-x-1/2 flex flex-col items-center" style={{ left: `${pct(mid)}%` }}>
              <span className="h-6 w-0.5 bg-slate-400" />
            </div>
            {/* Bid marker */}
            <div className="absolute top-3.5 -translate-x-1/2" style={{ left: `${pct(quote.bid)}%` }}>
              <span className="block h-3.5 w-1.5 rounded bg-emerald-600" />
            </div>
            {/* Reservation marker */}
            <div className="absolute top-3.5 -translate-x-1/2" style={{ left: `${pct(quote.reservationPrice)}%` }}>
              <span className="block h-3.5 w-3.5 rounded-full bg-violet-500 ring-2 ring-violet-300" />
            </div>
            {/* Ask marker */}
            <div className="absolute top-3.5 -translate-x-1/2" style={{ left: `${pct(quote.ask)}%` }}>
              <span className="block h-3.5 w-1.5 rounded bg-rose-600" />
            </div>
          </div>
        </div>

        <div className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 px-4 py-3 space-y-1.5">
          {inventory > 0 ? (
            <div>当前持有 <strong>+{inventory} 手多头库存</strong>：保留价 <code>r</code> 自动下移至 <strong>{quote.reservationPrice.toFixed(2)}</strong>，买单压低减少继续接货，卖单下移加速去库存。</div>
          ) : inventory < 0 ? (
            <div>当前持有 <strong>{inventory} 手空头库存</strong>：保留价 <code>r</code> 自动上移至 <strong>{quote.reservationPrice.toFixed(2)}</strong>，买单抬高加速回补，卖单抬高防止继续加空。</div>
          ) : (
            <div>当前库存为 0：买卖报价围绕中间价 <code>100.00</code> 严格对称；波动率 <code>σ</code> 越高，报价价差越宽以补偿持有存货期间的波动率方差风险（实盘还须另叠加防逆向选择偏离）。</div>
          )}
          {(quote.askCrossesBid || quote.bidCrossesAsk) && (
            <div className="text-amber-700 dark:text-amber-300 font-medium">
              ⚠️ 穿价提示：当前理论{quote.askCrossesBid ? `卖价 ${quote.ask.toFixed(2)} 已触及或低于市场买一 ${marketBid.toFixed(2)}` : `买价 ${quote.bid.toFixed(2)} 已触及或高于市场卖一 ${marketAsk.toFixed(2)}`}——若直接发普通限价单会瞬间变主动吃单（Taker）并付高费率；若想继续做被动挂单（Post-Only），须将报价夹紧在对手盘外一跳（{quote.askCrossesBid ? '卖价不低于 100.00' : '买价不高于 100.00'}），或明确转为主动清仓单。
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
