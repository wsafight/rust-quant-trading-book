import { useMemo, useState } from 'react';
import { useLabCompletion } from '../../lib/useLabCompletion';

const YEARS = ['2016', '2017', '2018', '2019', '2020', '2021', '2022', '2023', '2024', '2025'];
// Synthetic annual returns; scenario boosts illustrate bias, not empirical estimates.
const CLEAN_ANNUAL_PCT = [4.2, -3.5, -11.0, 9.5, 6.0, -2.5, -9.2, 3.8, 5.1, 2.4];

export default function SurvivorshipBiasLab() {
  const [hideDelisted, setHideDelisted] = useState<boolean>(false);
  const [lookaheadConstituents, setLookaheadConstituents] = useState<boolean>(false);
  const [badAdjMethod, setBadAdjMethod] = useState<boolean>(false);

  const touch = useLabCompletion('08b-survivorship-bias');

  const sim = useMemo(() => {
    const cleanNav: number[] = [100];
    const fakeNav: number[] = [100];

    for (let i = 0; i < YEARS.length; i += 1) {
      const baseRet = CLEAN_ANNUAL_PCT[i];
      cleanNav.push(cleanNav[i] * (1 + baseRet / 100));

      // Each data bug artificially inflates apparent historical return
      let boost = 0;
      if (hideDelisted) boost += i >= 2 ? 7.8 : 4.2; // removing bankrupt/delisted losers
      if (lookaheadConstituents) boost += 8.6; // cherry-picking future index winners
      if (badAdjMethod) boost += i % 2 === 1 ? 6.5 : 3.2; // look-ahead low-price screen & split-denominator distortion from forward-adjusted prices

      fakeNav.push(fakeNav[i] * (1 + (baseRet + boost) / 100));
    }

    const cleanFinal = cleanNav[cleanNav.length - 1];
    const fakeFinal = fakeNav[fakeNav.length - 1];
    const cleanCagr = (Math.pow(cleanFinal / 100, 1 / YEARS.length) - 1) * 100;
    const fakeCagr = (Math.pow(fakeFinal / 100, 1 / YEARS.length) - 1) * 100;
    const maxV = Math.max(150, Math.ceil(Math.max(...cleanNav, ...fakeNav) / 50) * 50);

    return { cleanNav, fakeNav, cleanFinal, fakeFinal, cleanCagr, fakeCagr, maxV };
  }, [hideDelisted, lookaheadConstituents, badAdjMethod]);

  const toPolyline = (arr: number[]) =>
    arr
      .map((v, idx) => {
        const x = 44 + (idx / (arr.length - 1)) * 468;
        const y = 18 + ((sim.maxV - v) / (sim.maxV - 50)) * 164;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const bugCount = Number(hideDelisted) + Number(lookaheadConstituents) + Number(badAdjMethod);

  return (
    <div className="my-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1621] p-5 sm:p-6 shadow-sm space-y-5">
      <div>
        <span className="inline-block rounded-md bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/25 px-2 py-0.5 text-[11px] font-semibold mb-1">
          交互体验台 · 历史数据「造假美颜」对比器
        </span>
        <h3 className="text-base font-bold text-slate-900 dark:text-white m-0!">
          不改一行策略代码：勾选 3 个数据毒药，看平庸策略如何“洗”成股神曲线
        </h3>
      </div>

      {/* 3 Data Trap Checkboxes */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => {
            setHideDelisted((v) => !v);
            touch();
          }}
          className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
            hideDelisted
              ? 'border-rose-500/50 bg-rose-500/10 text-rose-900 dark:text-rose-200'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold">
            <span>① 幸存者偏差</span>
            <span>{hideDelisted ? '已开启' : '已关闭'}</span>
          </div>
          <p className="text-[11px] opacity-85 mt-1 m-0!">
            数据库里悄悄删掉过去 10 年暴雷退市的垃圾股，只留活下来的赢家。
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setLookaheadConstituents((v) => !v);
            touch();
          }}
          className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
            lookaheadConstituents
              ? 'border-amber-500/50 bg-amber-500/10 text-amber-900 dark:text-amber-200'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold">
            <span>② 偷用未来成分股名单</span>
            <span>{lookaheadConstituents ? '已开启' : '已关闭'}</span>
          </div>
          <p className="text-[11px] opacity-85 mt-1 m-0!">
            拿 2025 年最新沪深 300 / 标普名单去回测 2016 年，提前押中十年大牛股。
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setBadAdjMethod((v) => !v);
            touch();
          }}
          className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
            badAdjMethod
              ? 'border-violet-500/50 bg-violet-500/10 text-violet-900 dark:text-violet-200'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold">
            <span>③ 复权口径误用（前复权低价筛选 / 等额前复权失真）</span>
            <span>{badAdjMethod ? '已开启' : '已关闭'}</span>
          </div>
          <p className="text-[11px] opacity-85 mt-1 m-0!">
            拿前复权历史价筛“低价股”等于提前押中未来多年高送转牛股，等额前复权甚至会出现近零/负分母放大涨幅；回测应按等比后复权算收益、不复权原价+公司行动做撮合。
          </p>
        </button>
      </div>

      {/* SVG Equity Chart */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-2">
          <span className="font-bold text-slate-800 dark:text-slate-200">
            同一套选股策略 10 年净值（起点 = 100）
          </span>
          <div className="flex gap-3 text-[11px] font-mono">
            <span className="text-slate-500 dark:text-slate-400">● 无偏差开关的合成基线</span>
            <span className="text-rose-600 dark:text-rose-400">
              ● 含 {bugCount} 项数据毒药的“美颜回测”
            </span>
          </div>
        </div>
        <svg viewBox="0 0 530 205" className="w-full h-auto select-none">
          {[sim.maxV, Math.round((sim.maxV + 100) / 2), 100, 50].map((v, idx) => {
            const y = 18 + ((sim.maxV - v) / (sim.maxV - 50)) * 164;
            return (
              <g key={`${v}-${idx}`}>
                <line
                  x1={44}
                  y1={y}
                  x2={514}
                  y2={y}
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-800"
                  strokeDasharray={v === 100 ? '0' : '3 3'}
                />
                <text
                  x={38}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 text-[9px] font-mono"
                >
                  {v}
                </text>
              </g>
            );
          })}

          <polyline
            fill="none"
            stroke="#64748b"
            strokeWidth={2.2}
            strokeDasharray="5 3"
            points={toPolyline(sim.cleanNav)}
          />
          <polyline
            fill="none"
            stroke={bugCount > 0 ? '#f43f5e' : '#10b981'}
            strokeWidth={2.6}
            points={toPolyline(sim.fakeNav)}
          />
        </svg>
      </div>

      {/* Comparison Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5">
          <div className="text-slate-500 dark:text-slate-400">教学基线（手工设定年度收益）</div>
          <div className="font-mono text-lg font-bold text-slate-900 dark:text-white mt-1">
            10 年终值 {sim.cleanFinal.toFixed(1)} · 年化 {sim.cleanCagr >= 0 ? '+' : ''}
            {sim.cleanCagr.toFixed(1)}%
          </div>
          <div className="text-slate-500 dark:text-slate-400 mt-0.5">
            勉强跑平通胀的平庸策略，根本不值得重仓实盘。
          </div>
        </div>

        <div
          className={`rounded-xl border p-3.5 ${
            bugCount > 0
              ? 'border-rose-500/40 bg-rose-500/8'
              : 'border-emerald-500/35 bg-emerald-500/8'
          }`}
        >
          <div className="text-slate-600 dark:text-slate-300">
            {bugCount > 0 ? `掺入 ${bugCount} 项数据污染后的“朋友圈战绩”` : '已清除全部数据污染（还原真相）'}
          </div>
          <div
            className={`font-mono text-lg font-bold mt-1 ${
              bugCount > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            10 年终值 {sim.fakeFinal.toFixed(1)} · 年化 {sim.fakeCagr >= 0 ? '+' : ''}{sim.fakeCagr.toFixed(1)}%
          </div>
          <div className="text-slate-600 dark:text-slate-300 mt-0.5">
            {bugCount > 0
              ? `本情景的年化差值为 +${(sim.fakeCagr - sim.cleanCagr).toFixed(1)} 个百分点（非实测偏差）`
              : '两条线完全重合，这就是为什么顶级量化把 70% 时间花在数据清洗上。'}
          </div>
        </div>
      </div>
    </div>
  );
}
