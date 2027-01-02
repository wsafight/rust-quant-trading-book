import { useMemo, useState } from 'react';
import { useLabCompletion } from '../../lib/useLabCompletion';

interface FactorPreset {
  id: 'dividend' | 'value' | 'small-cap';
  name: string;
  desc: string;
  baseBuckets: [number, number, number, number, number]; // Q1 (worst) -> Q5 (best) annual return %
  quakeShock: [number, number, number, number, number]; // sudden quant quake 3-day shock %
}

const FACTORS: FactorPreset[] = [
  {
    id: 'dividend',
    name: '高股息红利因子',
    desc: '按股息率把全市场股票从低到高分 5 组，买 Q5 最高分红组、避开 Q1 不分红垃圾组。',
    baseBuckets: [2.0, 5.2, 7.6, 10.4, 13.8],
    quakeShock: [2.8, 1.2, 0.0, -2.5, -5.2],
  },
  {
    id: 'value',
    name: '低估值价值因子',
    desc: '按市盈率/市净率把股票从贵到便宜分 5 组，长期买便宜资产、避开天价泡沫组。',
    baseBuckets: [1.5, 4.8, 8.0, 11.2, 14.5],
    quakeShock: [4.2, 1.8, -0.4, -3.6, -7.4],
  },
  {
    id: 'small-cap',
    name: '小盘微盘因子（最易踩踏）',
    desc: '按市值从大到小分 5 组，过去几年超额极猛，但流动性最脆、一旦踩踏杀伤力惊人！',
    baseBuckets: [4.0, 6.2, 9.5, 14.2, 21.0],
    quakeShock: [5.5, 1.5, -2.5, -9.8, -19.5],
  },
];

export default function FactorCrowdingLab() {
  const [factorId, setFactorId] = useState<'dividend' | 'value' | 'small-cap'>('small-cap');
  const [crowding, setCrowding] = useState<number>(30); // 0..100%
  const [quakeActive, setQuakeActive] = useState<boolean>(false);

  const touch = useLabCompletion('18c-factor-crowding');
  const preset = FACTORS.find((f) => f.id === factorId) ?? FACTORS[0];

  const buckets = useMemo(() => {
    const labels = ['Q1 最差组', 'Q2', 'Q3 市场均值', 'Q4', 'Q5 因子最优组'];
    const mean = preset.baseBuckets[2];
    // As crowding rises, excess alpha above/below mean compresses sharply
    const alphaKeep = 1 - (crowding / 100) * 0.78;
    return labels.map((label, idx) => {
      const baseAlpha = preset.baseBuckets[idx] - mean;
      const normalRet = mean + baseAlpha * alphaKeep;
      const shock = quakeActive ? preset.quakeShock[idx] * (crowding / 100) * 1.35 : 0;
      const value = quakeActive ? shock : normalRet;
      return { label, normalRet, shock, value };
    });
  }, [preset, crowding, quakeActive]);

  const longShortSpread = buckets[4].value - buckets[0].value;

  return (
    <div className="my-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1621] p-5 sm:p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-block rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/25 px-2 py-0.5 text-[11px] font-semibold mb-1">
            交互体验台 · 多因子 5 档分组与「量化踩踏」模拟器
          </span>
          <h3 className="text-base font-bold text-slate-900 dark:text-white m-0!">
            看懂单调分组柱状图，以及所有人扎堆买同一个因子时的惨烈踩踏
          </h3>
        </div>
        <button
          type="button"
          onClick={() => {
            setQuakeActive((v) => !v);
            touch();
          }}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer border transition-colors ${
            quakeActive
              ? 'bg-rose-600 text-white border-rose-600'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20'
          }`}
        >
          {quakeActive ? '恢复平时年化收益视图' : '⚡ 模拟突发量化踩踏（3 天暴击）'}
        </button>
      </div>

      {/* Factor switcher */}
      <div className="space-y-2">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {FACTORS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setFactorId(f.id);
                touch();
              }}
              className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition-colors cursor-pointer ${
                factorId === f.id
                  ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400'
              }`}
            >
              {f.name}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 m-0!">{preset.desc}</p>
      </div>

      {/* Crowding slider */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-4">
        <label className="block space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-slate-600 dark:text-slate-300 font-medium">
              市场跟风资金拥挤度（多少机构都在用同一个因子）
            </span>
            <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
              {crowding}% 拥挤
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={crowding}
            onChange={(e) => {
              setCrowding(Number(e.target.value));
              touch();
            }}
            className="w-full accent-amber-500 cursor-pointer"
          />
          <div className="flex justify-between text-[10px] text-slate-400">
            <span>0%（蓝海无人发现）</span>
            <span>50%（逐渐变热）</span>
            <span>100%（人满为患极度危险）</span>
          </div>
        </label>
      </div>

      {/* 5-quantile Bar Chart */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-4 space-y-3">
        <div className="flex flex-wrap justify-between items-center text-xs gap-2">
          <span className="font-bold text-slate-800 dark:text-slate-200">
            {quakeActive ? '⚡ 踩踏爆发：3 天涨跌幅（全部反着走！）' : '平时 5 档分组预期年化收益（越像楼梯越有效）'}
          </span>
          <span
            className={`font-mono font-bold ${
              longShortSpread >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            多空超额（Q5 - Q1）：{longShortSpread >= 0 ? '+' : ''}
            {longShortSpread.toFixed(1)}%
          </span>
        </div>

        <div className="grid grid-cols-5 gap-2 sm:gap-3 pt-2">
          {(() => {
            const maxAbsVal = Math.max(15, ...buckets.map((x) => Math.abs(x.value)));
            return buckets.map((b, idx) => {
            const halfPct = Math.min(100, (Math.abs(b.value) / maxAbsVal) * 100);
            const isZero = Math.abs(b.value) < 0.05;
            const pos = b.value >= 0;
            return (
              <div key={b.label} className="flex flex-col items-center gap-1.5">
                <span
                  className={`font-mono text-[11px] font-bold ${
                    isZero
                      ? 'text-slate-500 dark:text-slate-400'
                      : pos
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {b.value >= 0 ? '+' : ''}
                  {b.value.toFixed(1)}%
                </span>
                {/* Bidirectional zero-centered bar track: positive grows up, negative drops down */}
                <div className="w-full max-w-14 h-36 flex flex-col bg-slate-200/40 dark:bg-slate-800/40 rounded-lg overflow-hidden p-1">
                  <div className="flex-1 flex items-end justify-center border-b border-slate-400/70 dark:border-slate-500/70">
                    {!isZero && pos && (
                      <div
                        className={`w-full rounded-t-md transition-all duration-300 ${
                          idx === 4
                            ? 'bg-emerald-500'
                            : idx === 0
                              ? 'bg-slate-400'
                              : 'bg-sky-500/80'
                        }`}
                        style={{ height: `${Math.max(8, halfPct)}%` }}
                      />
                    )}
                  </div>
                  <div className="flex-1 flex items-start justify-center">
                    {!isZero && !pos && (
                      <div
                        className="w-full rounded-b-md transition-all duration-300 bg-rose-500"
                        style={{ height: `${Math.max(8, halfPct)}%` }}
                      />
                    )}
                  </div>
                </div>
                <span className="text-[10px] sm:text-[11px] text-slate-600 dark:text-slate-300 text-center leading-tight">
                  {b.label}
                </span>
              </div>
            );
          });
          })()}
        </div>
      </div>

      <div
        className={`rounded-xl border px-4 py-3 text-xs leading-relaxed ${
          quakeActive
            ? 'border-rose-500/45 bg-rose-500/10 text-rose-900 dark:text-rose-200'
            : 'border-sky-500/30 bg-sky-500/8 text-sky-900 dark:text-sky-200'
        }`}
      >
        {quakeActive ? (
          <span>
            <strong>拥挤去杠杆的核心传导机制（如 2007 美国市场中性量化地震）：</strong>
            成百上千家基金在同质因子上持仓高度雷同，一家被迫砍仓砸低 Q5 价格，引发同行触发风控夺门而出；而在 2024 年初 A 股小微盘风波中，除因子拥挤外还叠加了显著的市值风格暴露、DMA 杠杆强平与股指期货深贴水等多重放大器。拥挤度（{crowding}%）越高，踩踏瞬间摔得越惨！
          </span>
        ) : (
          <span>
            <strong>看懂因子有效性的黄金标准：</strong>
            不是只看 Q5 赚了多少，而是看 <strong>Q1 → Q2 → Q3 → Q4 → Q5 是否呈现平稳递增的阶梯（单调性）</strong>；但一旦全市场都涌进来买（拖动拥挤度往右），超额收益就会被买贵、迅速变薄。
          </span>
        )}
      </div>
    </div>
  );
}
