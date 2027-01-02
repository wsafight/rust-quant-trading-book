import { useMemo, useState } from 'react';
import { useLabCompletion } from '../../lib/useLabCompletion';

const IOPV = 1.0;
const INVEST = 100_000;

export default function EtfArbitrageLab() {
  const [hypePct, setHypePct] = useState<number>(14); // retail buying heat pushing market price up
  const [quotaOpen, setQuotaOpen] = useState<boolean>(false);
  const [announcedReopen, setAnnouncedReopen] = useState<boolean>(false);

  const touch = useLabCompletion('05c-etf-arbitrage');

  const result = useMemo(() => {
    // When primary market creation quota is open, arbitrageurs cap premium around ~0.4%
    const effectivePremiumPct = quotaOpen || announcedReopen ? Math.min(0.4, hypePct * 0.05) : hypePct;
    const marketPrice = IOPV * (1 + effectivePremiumPct / 100);
    // If you bought at hyped price (before reopen) and then quota reopens, price falls back to marketPrice (~1.004)
    const boughtAtPrice = IOPV * (1 + hypePct / 100);
    const collapseTarget = IOPV * (1 + Math.min(0.4, hypePct * 0.05) / 100);
    const collapseLossPct = ((collapseTarget - boughtAtPrice) / boughtAtPrice) * 100;
    const collapseLossYuan = INVEST * (collapseLossPct / 100);

    return {
      effectivePremiumPct,
      marketPrice,
      boughtAtPrice,
      collapseTarget,
      collapseLossPct,
      collapseLossYuan,
    };
  }, [hypePct, quotaOpen, announcedReopen]);

  return (
    <div className="my-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1621] p-5 sm:p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-block rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/25 px-2 py-0.5 text-[11px] font-semibold mb-1">
            交互体验台 · ETF 折溢价与一二级市场搬砖模拟器
          </span>
          <h3 className="text-base font-bold text-slate-900 dark:text-white m-0!">
            1 块钱的果篮为什么能炒到 1.15 元？溢价又怎么在一夜之间蒸发？
          </h3>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              setQuotaOpen(true);
              setAnnouncedReopen(false);
              touch();
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer border transition-colors ${
              quotaOpen
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            申购通道畅通（可套利）
          </button>
          <button
            type="button"
            onClick={() => {
              setQuotaOpen(false);
              setAnnouncedReopen(false);
              touch();
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer border transition-colors ${
              !quotaOpen && !announcedReopen
                ? 'bg-rose-600 text-white border-rose-600'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            外汇额度用尽（暂停申购）
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-4 space-y-3">
        <label className="block space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-slate-600 dark:text-slate-300 font-medium">
              场内抢购狂热情绪（试图把场内价推高多少）
            </span>
            <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
              +{hypePct}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={25}
            step={1}
            value={hypePct}
            onChange={(e) => {
              setHypePct(Number(e.target.value));
              setAnnouncedReopen(false);
              touch();
            }}
            className="w-full accent-rose-500 cursor-pointer"
          />
        </label>

        {!quotaOpen && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
            <span className="text-xs text-slate-600 dark:text-slate-300">
              假设你按高溢价 <strong>{result.boughtAtPrice.toFixed(3)} 元</strong> 买了 10 万元：
            </span>
            <button
              type="button"
              onClick={() => {
                setAnnouncedReopen((v) => !v);
                touch();
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                announcedReopen
                  ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900'
                  : 'bg-amber-600 hover:bg-amber-500 text-white'
              }`}
            >
              {announcedReopen ? '恢复限购前高溢价状态' : '⚡ 模拟公告：明天放开大额申购！'}
            </button>
          </div>
        )}
      </div>

      {/* Visual comparison bars */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/6 p-4 space-y-2">
          <div className="flex justify-between items-center text-xs">
            <span className="font-semibold text-emerald-700 dark:text-emerald-300">
              底层一篮子股票真实价值（IOPV）
            </span>
            <span className="font-mono text-base font-bold text-slate-900 dark:text-white">
              {IOPV.toFixed(3)} 元
            </span>
          </div>
          <div className="h-4 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
            <div className="h-full bg-emerald-500 rounded-full" style={{ width: '75%' }} />
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            海外底层指数根本没涨，这一篮子股票就值 1.000 元。
          </div>
        </div>

        <div
          className={`rounded-xl border p-4 space-y-2 ${
            result.effectivePremiumPct > 3
              ? 'border-rose-500/40 bg-rose-500/8'
              : 'border-sky-500/30 bg-sky-500/6'
          }`}
        >
          <div className="flex justify-between items-center text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              场内二级市场交易价格
            </span>
            <span
              className={`font-mono text-base font-bold ${
                result.effectivePremiumPct > 3
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-sky-600 dark:text-sky-400'
              }`}
            >
              {result.marketPrice.toFixed(3)} 元（溢价 +{result.effectivePremiumPct.toFixed(1)}%）
            </span>
          </div>
          <div className="h-4 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                result.effectivePremiumPct > 3 ? 'bg-rose-500' : 'bg-sky-500'
              }`}
              style={{ width: `${Math.min(100, 75 * (1 + result.effectivePremiumPct / 100))}%` }}
            />
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {quotaOpen
              ? '申购通道畅通时，做市商与套利资金会按近似净值成本申购新份额并在场内卖出，把溢价压回 ~0.4% 以内。'
              : announcedReopen
                ? `公告恢复申购后，抢跑卖盘把场内价砸回 ${result.marketPrice.toFixed(3)} 元附近，高溢价泡沫迅速蒸发！`
                : '额度关停，套利机构无法造出新份额供给，散户情绪把 1 块钱的篮子硬生生炒出了高溢价！'}
          </div>
        </div>
      </div>

      {/* Warning banner */}
      <div
        className={`rounded-xl border px-4 py-3 text-xs leading-relaxed ${
          announcedReopen
            ? 'border-rose-500/45 bg-rose-500/12 text-rose-800 dark:text-rose-200'
            : quotaOpen
              ? 'border-emerald-500/35 bg-emerald-500/8 text-emerald-800 dark:text-emerald-200'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200'
        }`}
      >
        {quotaOpen ? (
          <span>
            <strong>为什么平时宽基 ETF 几乎没有高溢价？</strong> 因为一级市场（申购赎回）和二级市场（盘口买卖）打通着：只要场内溢价明显高出申赎费、汇率与交收摩擦成本，套利资金就会通过申购新份额并在场内卖出赚取毛差价（注意：跨境 QDII 普遍为现金替代且有交收时差与汇率波动，并非绝对无风险），同时把场内价拉回净值附近。
          </span>
        ) : announcedReopen ? (
          <span>
            <strong>高溢价接盘惨案落地：</strong> 就算海外指数明天<strong>一分钱都没跌</strong>，只要基金放开申购、场内价回落至 {result.collapseTarget.toFixed(3)} 元（溢价回落至 +{result.effectivePremiumPct.toFixed(1)}%），你昨天花 10 万元按 {result.boughtAtPrice.toFixed(3)} 元买进的份额立刻亏掉{' '}
            <strong>¥{Math.abs(Math.round(result.collapseLossYuan)).toLocaleString()}（{result.collapseLossPct.toFixed(1)}%）</strong>！
          </span>
        ) : hypePct <= 1 ? (
          <span>
            <strong>当前场内情绪平稳：</strong> 虽然申购额度暂停，但当前买盘情绪温和（溢价仅 +{result.effectivePremiumPct.toFixed(1)}%），场内价基本贴近 IOPV 净值运行；只有当情绪被炒热拉高溢价后，追高接盘才会面临恢复申购时的剧烈溢价坍塌。
          </span>
        ) : (
          <span>
            <strong>高溢价危险区：</strong> 你现在花 {result.boughtAtPrice.toFixed(3)} 元买只值 1.000 元的资产，等于刚进场就先多付了{' '}
            <strong>{hypePct}% 的空气溢价</strong>。一旦基金公司恢复申购、场内价回落至 {result.collapseTarget.toFixed(3)} 元附近，就算底层指数完全没跌，也会直接砸出{' '}
            <strong>{result.collapseLossPct.toFixed(1)}%</strong> 的瞬间亏损——点上方黄色按钮看看后果！
          </span>
        )}
      </div>
    </div>
  );
}
