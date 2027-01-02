import { useMemo, useState } from 'react';
import { useLabCompletion } from '../../lib/useLabCompletion';

const BASE_RATE = 3.0;

const PRESETS = [
  { label: '大放水低利率（1.0%）', rate: 1.0 },
  { label: '中性基准（3.0%）', rate: 3.0 },
  { label: '暴力加息抗通胀（5.5%）', rate: 5.5 },
];

export default function RateGravityLab() {
  const [rate, setRate] = useState<number>(3.0);
  const touch = useLabCompletion('05d-rate-gravity');

  const assets = useMemo(() => {
    const dr = rate - BASE_RATE; // percentage points change
    // Intuitive duration / DCF sensitivity models
    const cashYield = Math.max(0.2, rate - 0.2);
    const cashPriceChg = 0;
    const bondChg = Math.max(-35, Math.min(35, -8.5 * dr + 0.35 * dr * dr));
    // Dividend stocks: pure-DCF perpetuity duration is long, but near-term cash dividends + nominal earnings inflation
    // buffer keep empirical rate-hike sensitivity milder than a fixed-coupon 10Y Treasury (aligning with 00C AssetClassesLab).
    const dividendChg = Math.max(-35, Math.min(35, -6.5 * dr + 0.25 * dr * dr));
    const growthChg = Math.max(-55, Math.min(65, -16.5 * dr + 1.1 * dr * dr));

    return [
      {
        name: '短期现金 / 货币基金',
        durationTag: '久期 ≈ 0 年',
        priceChg: cashPriceChg,
        extra: `当前年化利息约 ${cashYield.toFixed(1)}%`,
        reason: '几乎没有价格波动；加息时利息水涨船高，降息时躺赢利息缩水。',
        color: 'bg-slate-500',
      },
      {
        name: '10 年期长期国债',
        durationTag: '久期 ≈ 8.5 年',
        priceChg: bondChg,
        extra: dr > 0 ? '新债利息更高，老债被迫打折' : dr < 0 ? '老债高息变抢手，债价大涨' : '处于基准定价',
        reason: '利率每下降 1%，10 年期国债价格大约上涨 8.5%；反之加息时老国债账面也会跌！',
        color: 'bg-sky-500',
      },
      {
        name: '高股息红利股',
        durationTag: '现金流靠前（相对成长股久期更短）',
        priceChg: dividendChg,
        extra: '近端分红 + 通胀期盈利缓冲',
        reason: '虽然永续股息的纯折现久期不短于国债，但近端现金分红高且通胀加息期名义盈利常能上调缓冲，因此经验上既比成长股更抗跌，也常比固定票息 10 年国债温和。',
        color: 'bg-emerald-500',
      },
      {
        name: '高成长科技股（远期现金流主导）',
        durationTag: '利润在 10 年后（隐含久期 ≈ 16 年）',
        priceChg: growthChg,
        extra: '远期利润折现对利率极度敏感',
        reason: '利润大头都在 5~10 年以后，利率越高、未来 1 块钱折回今天越不值钱，所以加息最先杀高估值成长股！',
        color: 'bg-violet-500',
      },
    ];
  }, [rate]);

  // Simple DCF intuition: what is ¥100 received 10 years later worth today?
  const pv10Yr = 100 / Math.pow(1 + rate / 100, 10);

  return (
    <div className="my-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1621] p-5 sm:p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-block rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/25 px-2 py-0.5 text-[11px] font-semibold mb-1">
            交互体验台 · 利率“地心引力”估值联动台
          </span>
          <h3 className="text-base font-bold text-slate-900 dark:text-white m-0!">
            拖动无风险基准利率：看 4 类资产估值如何按“久期”剧烈跷跷板
          </h3>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setRate(p.rate);
                touch();
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:border-sky-500/50 cursor-pointer"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Slider */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-4 space-y-3">
        <label className="block space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-slate-600 dark:text-slate-300 font-medium">
              央行 / 10 年国债无风险基准利率（基准 3.0%）
            </span>
            <span className="font-mono text-sm font-bold text-sky-600 dark:text-sky-400">
              {rate.toFixed(2)}%（{rate > BASE_RATE ? `加息 +${(rate - BASE_RATE).toFixed(2)}%` : rate < BASE_RATE ? `降息 ${(BASE_RATE - rate).toFixed(2)}%` : '基准'}）
            </span>
          </div>
          <input
            type="range"
            min={0.5}
            max={6.5}
            step={0.25}
            value={rate}
            onChange={(e) => {
              setRate(Number(e.target.value));
              touch();
            }}
            className="w-full accent-sky-600 cursor-pointer"
          />
        </label>

        <div className="rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 px-3 py-2 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>折现率直观体检：</strong>在 {rate.toFixed(2)}% 利率下，承诺 <strong>10 年后才给你的 100 块钱</strong>，放到今天只值：
          </span>
          <span className="font-mono text-sm font-bold text-violet-600 dark:text-violet-400">
            ¥{pv10Yr.toFixed(1)}
          </span>
        </div>
      </div>

      {/* Asset Impact Bars */}
      <div className="space-y-2.5">
        {assets.map((a) => {
          const width = Math.min(100, Math.abs(a.priceChg) * 1.6);
          const pos = a.priceChg > 0.05;
          const neg = a.priceChg < -0.05;
          return (
            <div
              key={a.name}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-3.5 space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${a.color}`} />
                  <span className="font-bold text-slate-900 dark:text-white">{a.name}</span>
                  <span className="rounded bg-slate-200/70 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:text-slate-300">
                    {a.durationTag}
                  </span>
                </div>
                <span
                  className={`font-mono text-sm font-bold ${
                    pos
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : neg
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-500'
                  }`}
                >
                  估值变动 {a.priceChg > 0 ? '+' : ''}
                  {a.priceChg.toFixed(1)}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-200 ${
                    pos ? 'bg-emerald-500' : neg ? 'bg-rose-500' : 'bg-slate-400'
                  }`}
                  style={{ width: `${Math.max(4, width)}%` }}
                />
              </div>
              <div className="flex flex-wrap justify-between gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                <span>{a.reason}</span>
                <span className="font-mono text-slate-600 dark:text-slate-300">{a.extra}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
