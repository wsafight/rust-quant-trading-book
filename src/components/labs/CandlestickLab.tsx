import { useEffect, useMemo, useState } from 'react';
import { markLabComplete } from '../../lib/progress';

interface TickPoint {
  step: number;
  time: string;
  price: number;
  volume: number;
  minuteIdx: number;
}

interface PathPreset {
  id: 'dip-first' | 'rally-first';
  label: string;
  shortTag: string;
  ticks: TickPoint[];
}

// Both paths share identical full-window OHLCV:
// Open = 100.0, High = 105.0, Low = 95.0, Close = 103.0, Total Volume = 1200
const PATH_PRESETS: PathPreset[] = [
  {
    id: 'dip-first',
    label: '路径 A：先急跌砸穿 → 再 V 型拉起',
    shortTag: '先跌到 95 再涨到 105',
    ticks: [
      { step: 1, time: '09:30', price: 100.0, volume: 110, minuteIdx: 0 },
      { step: 2, time: '09:30:30', price: 97.6, volume: 140, minuteIdx: 0 },
      { step: 3, time: '09:31', price: 95.0, volume: 190, minuteIdx: 0 },
      { step: 4, time: '09:31:30', price: 96.4, volume: 90, minuteIdx: 1 },
      { step: 5, time: '09:32', price: 98.5, volume: 80, minuteIdx: 1 },
      { step: 6, time: '09:32:30', price: 99.8, volume: 70, minuteIdx: 2 },
      { step: 7, time: '09:33', price: 101.6, volume: 100, minuteIdx: 2 },
      { step: 8, time: '09:33:30', price: 103.4, volume: 120, minuteIdx: 3 },
      { step: 9, time: '09:34', price: 105.0, volume: 130, minuteIdx: 3 },
      { step: 10, time: '09:34:20', price: 104.1, volume: 60, minuteIdx: 4 },
      { step: 11, time: '09:34:40', price: 102.5, volume: 50, minuteIdx: 4 },
      { step: 12, time: '09:35', price: 103.0, volume: 60, minuteIdx: 4 },
    ],
  },
  {
    id: 'rally-first',
    label: '路径 B：先冲高诱多 → 再跳水回踩 → 尾盘拉回',
    shortTag: '先涨到 105 再跌到 95',
    ticks: [
      { step: 1, time: '09:30', price: 100.0, volume: 120, minuteIdx: 0 },
      { step: 2, time: '09:30:30', price: 102.8, volume: 150, minuteIdx: 0 },
      { step: 3, time: '09:31', price: 105.0, volume: 170, minuteIdx: 0 },
      { step: 4, time: '09:31:30', price: 102.4, volume: 100, minuteIdx: 1 },
      { step: 5, time: '09:32', price: 99.6, volume: 90, minuteIdx: 1 },
      { step: 6, time: '09:32:30', price: 97.2, volume: 110, minuteIdx: 2 },
      { step: 7, time: '09:33', price: 95.0, volume: 150, minuteIdx: 2 },
      { step: 8, time: '09:33:30', price: 97.8, volume: 70, minuteIdx: 3 },
      { step: 9, time: '09:34', price: 100.4, volume: 60, minuteIdx: 3 },
      { step: 10, time: '09:34:20', price: 101.9, volume: 60, minuteIdx: 4 },
      { step: 11, time: '09:34:40', price: 103.5, volume: 60, minuteIdx: 4 },
      { step: 12, time: '09:35', price: 103.0, volume: 60, minuteIdx: 4 },
    ],
  },
];

interface Candle {
  label: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  note?: string;
}

const ONE_MIN_CANDLES: Candle[] = [
  { label: '09:31', open: 100.0, high: 100.4, low: 95.0, close: 96.2, volume: 440, note: '放量急跌，空头占优' },
  { label: '09:32', open: 96.2, high: 98.8, low: 95.6, close: 98.5, volume: 210, note: '低位承接，止跌企稳' },
  { label: '09:33', open: 98.5, high: 101.8, low: 98.2, close: 101.5, volume: 190, note: '买盘反攻，收复失地' },
  { label: '09:34', open: 101.5, high: 105.0, low: 101.2, close: 104.2, volume: 250, note: '放量冲高，触及全段最高价' },
  { label: '09:35', open: 104.2, high: 104.6, low: 102.4, close: 103.0, volume: 110, note: '缩量回落，留下上影线' },
];

interface Archetype {
  id: string;
  name: string;
  badge: string;
  open: number;
  high: number;
  low: number;
  close: number;
  whatHappened: string;
  quantWarning: string;
}

const ARCHETYPES: Archetype[] = [
  {
    id: 'marubozu',
    name: '光头光脚大阳线',
    badge: '单边强势',
    open: 96.0,
    high: 104.2,
    low: 96.0,
    close: 104.2,
    whatHappened: '从开盘一路涨到收盘，几乎没有回头，说明这一时段买盘占据压倒性优势。',
    quantWarning: '只代表“刚刚很强”，不等于下一根必涨——利好兑现后的冲高往往紧接着获利回吐。',
  },
  {
    id: 'upper-wick',
    name: '长上影线',
    badge: '冲高回落',
    open: 99.6,
    high: 105.2,
    low: 99.2,
    close: 100.4,
    whatHappened: '盘中一度拉高到 105.2，但上方卖单蜂拥而出，把价格硬生生打回起点附近。',
    quantWarning: '说明高位有抛压，但既可能是见顶出货，也可能是向上试探筹码；绝不能单凭一根影线盲目做空。',
  },
  {
    id: 'lower-wick',
    name: '长下影线',
    badge: '探底回升',
    open: 100.6,
    high: 101.0,
    low: 94.8,
    close: 99.9,
    whatHappened: '盘中一度大跌砸到 94.8，但低位抄底资金把价格迅速拉回，空头没守住战果。',
    quantWarning: '说明 95 附近当时有人接盘，但不保证下一根不会继续跌穿——下跌趋势里经常出现“接飞刀下影线”。',
  },
  {
    id: 'doji',
    name: '十字星（开 ≈ 收）',
    badge: '多空打平',
    open: 100.0,
    high: 104.6,
    low: 95.4,
    close: 100.1,
    whatHappened: '上下剧烈扫荡了将近 10% 的幅度，最后收盘几乎回到原点，说明多空分歧极大。',
    quantWarning: '十字星只告诉你“刚才打得很激烈、波动放大”，它本身不包含“接下来往哪边突破”的方向答案。',
  },
];

function computeOhlcv(ticks: TickPoint[]): Candle {
  const open = ticks[0].price;
  const close = ticks[ticks.length - 1].price;
  let high = open;
  let low = open;
  let volume = 0;
  for (const t of ticks) {
    if (t.price > high) high = t.price;
    if (t.price < low) low = t.price;
    volume += t.volume;
  }
  return { label: '09:30–09:35', open, high, low, close, volume };
}

function aggregateCandles(candles: Candle[]): Candle {
  return {
    label: '5 分钟合并 K 线',
    open: candles[0].open,
    high: Math.max(...candles.map((c) => c.high)),
    low: Math.min(...candles.map((c) => c.low)),
    close: candles[candles.length - 1].close,
    volume: candles.reduce((sum, c) => sum + c.volume, 0),
  };
}

export default function CandlestickLab() {
  const [mode, setMode] = useState<'path-hiding' | 'timeframe' | 'archetypes'>('path-hiding');
  const [pathId, setPathId] = useState<'dip-first' | 'rally-first'>('dip-first');
  const [colorScheme, setColorScheme] = useState<'cn' | 'intl'>('intl');
  const [progressStep, setProgressStep] = useState<number>(12);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [stopLoss, setStopLoss] = useState<number>(96.0);
  const [takeProfit, setTakeProfit] = useState<number>(104.0);
  const [timeframeView, setTimeframeView] = useState<'1m' | '5m'>('1m');
  const [selectedMinute, setSelectedMinute] = useState<number>(0);
  const [selectedArchetypeId, setSelectedArchetypeId] = useState<string>(ARCHETYPES[0].id);
  // Lesson 00D asks for three experiments: play a path and compare A/B, fold 1m into 5m,
  // and inspect all four candle archetypes. Completion requires all three milestones.
  const [done, setDone] = useState({
    pathPlayed: false,
    pathSwitched: false,
    timeframeFolded: false,
    archetypes: [ARCHETYPES[0].id] as string[],
  });
  const pathDone = done.pathPlayed && done.pathSwitched;
  const timeframeDone = done.timeframeFolded;
  const archetypeDone = done.archetypes.length >= ARCHETYPES.length;

  useEffect(() => {
    if (pathDone && timeframeDone && archetypeDone) markLabComplete('00d-candlestick-kline');
  }, [pathDone, timeframeDone, archetypeDone]);

  const preset = PATH_PRESETS.find((p) => p.id === pathId) ?? PATH_PRESETS[0];
  const visibleTicks = preset.ticks.slice(0, progressStep);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setProgressStep((prev) => Math.min(preset.ticks.length, prev + 1));
    }, 450);
    return () => window.clearInterval(timer);
  }, [isPlaying, preset.ticks.length]);

  useEffect(() => {
    if (!isPlaying || progressStep < preset.ticks.length) return;
    setIsPlaying(false);
    setDone((prev) => (prev.pathPlayed ? prev : { ...prev, pathPlayed: true }));
  }, [isPlaying, progressStep, preset.ticks.length]);

  const togglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (progressStep >= preset.ticks.length) {
      setProgressStep(1);
    }
    setIsPlaying(true);
  };

  // Colors: CN (red up / emerald down) vs International (emerald up / red down)
  const palette = useMemo(() => {
    if (colorScheme === 'cn') {
      return {
        upFill: '#f43f5e',
        upStroke: '#e11d48',
        upBg: 'bg-rose-500/12 border-rose-500/30 text-rose-700 dark:text-rose-300',
        downFill: '#10b981',
        downStroke: '#059669',
        downBg: 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300',
      };
    }
    return {
      upFill: '#10b981',
      upStroke: '#059669',
      upBg: 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300',
      downFill: '#f43f5e',
      downStroke: '#e11d48',
      downBg: 'bg-rose-500/12 border-rose-500/30 text-rose-700 dark:text-rose-300',
    };
  }, [colorScheme]);

  const candle = useMemo(() => computeOhlcv(visibleTicks), [visibleTicks]);
  const isUp = candle.close >= candle.open;
  const isFinished = progressStep === preset.ticks.length;

  const tradeOutcome = useMemo(() => {
    const entry = preset.ticks[0].price;
    for (let i = 1; i < visibleTicks.length; i += 1) {
      const t = visibleTicks[i];
      if (t.price <= stopLoss) {
        return {
          status: 'stopped' as const,
          hitStep: t.step,
          text: `在第 ${t.step} 笔（${t.time}）先触及止损线 ${stopLoss.toFixed(1)} 元，被迫亏 ${Math.abs(((stopLoss - entry) / entry) * 100).toFixed(1)}% 出局，后面再涨回 103 元也与你无关！`,
        };
      }
      if (t.price >= takeProfit) {
        return {
          status: 'profit' as const,
          hitStep: t.step,
          text: `在第 ${t.step} 笔（${t.time}）先触及止盈线 ${takeProfit.toFixed(1)} 元，稳稳赚 +${(((takeProfit - entry) / entry) * 100).toFixed(1)}% 落袋，避开了后面的下跌！`,
        };
      }
    }
    const last = visibleTicks[visibleTicks.length - 1];
    const pnlPct = ((last.price - entry) / entry) * 100;
    return {
      status: 'open' as const,
      hitStep: null,
      text: `截至目前既未打到止损也没触及止盈，仍持仓中（当前浮动盈亏 ${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%）。`,
    };
  }, [preset, visibleTicks, stopLoss, takeProfit]);

  const fiveMinAgg = useMemo(() => aggregateCandles(ONE_MIN_CANDLES), []);

  const minP = 93.5;
  const maxP = 106.5;
  const priceToY = (p: number, top = 18, height = 184) =>
    top + ((maxP - p) / (maxP - minP)) * height;

  const linePoints = visibleTicks
    .map((t, idx) => {
      const x = 36 + (idx / (preset.ticks.length - 1)) * 288;
      const y = priceToY(t.price);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const upperWick = candle.high - Math.max(candle.open, candle.close);
  const bodySize = Math.abs(candle.close - candle.open);
  const lowerWick = Math.min(candle.open, candle.close) - candle.low;

  const activeMinCandle = ONE_MIN_CANDLES[selectedMinute] ?? ONE_MIN_CANDLES[0];
  const activeArchetype = ARCHETYPES.find((a) => a.id === selectedArchetypeId) ?? ARCHETYPES[0];

  return (
    <div className="my-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1621] p-5 sm:p-6 shadow-sm space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-block rounded-md bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-500/25 px-2 py-0.5 text-[11px] font-semibold mb-1">
            交互体验台 · K 线诞生与路径隐瞒实验室
          </span>
          <h3 className="text-base font-bold text-slate-900 dark:text-white m-0!">
            把逐笔成交压成一根蜡烛：看懂 OHLCV，也看清它隐瞒了什么
          </h3>
        </div>

        {/* Color scheme switcher */}
        <div className="flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setColorScheme('cn')}
            className={`rounded-md px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
              colorScheme === 'cn'
                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
            }`}
          >
            红涨绿跌（A 股）
          </button>
          <button
            type="button"
            onClick={() => setColorScheme('intl')}
            className={`rounded-md px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
              colorScheme === 'intl'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
            }`}
          >
            绿涨红跌（美股/加密）
          </button>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setMode('path-hiding')}
          className={`rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer ${
            mode === 'path-hiding'
              ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="text-xs font-bold">实验一：双路径同 K 线</div>
          <div className="text-[11px] opacity-80 mt-0.5">动态播放 + 看路径如何被隐藏</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setIsPlaying(false);
            setMode('timeframe');
          }}
          className={`rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer ${
            mode === 'timeframe'
              ? 'border-sky-500/50 bg-sky-500/10 text-sky-800 dark:text-sky-200'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="text-xs font-bold">实验二：周期折叠（1m→5m）</div>
          <div className="text-[11px] opacity-80 mt-0.5">5 根细烛合并为 1 根大 K 线</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setIsPlaying(false);
            setMode('archetypes');
          }}
          className={`rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer ${
            mode === 'archetypes'
              ? 'border-violet-500/50 bg-violet-500/10 text-violet-800 dark:text-violet-200'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="text-xs font-bold">实验三：4 种常见长相速览</div>
          <div className="text-[11px] opacity-80 mt-0.5">看懂刚发生了什么（不做预测）</div>
        </button>
      </div>

      {mode === 'path-hiding' && (
        <div className="space-y-4">
          {/* Path Switcher */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {PATH_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setPathId(p.id);
                  setDone((prev) => (prev.pathSwitched ? prev : { ...prev, pathSwitched: true }));
                }}
                className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                  pathId === p.id
                    ? 'border-teal-500/60 bg-teal-500/10 text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="text-xs font-bold">{p.label}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {p.shortTag}（完整窗口 OHLC 均为 100 / 105 / 95 / 103）
                </div>
              </button>
            ))}
          </div>

          {/* Sliders + Play button */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="text-slate-600 dark:text-slate-300 font-medium">
                  时间进度（{progressStep}/12）
                </span>
                <button
                  type="button"
                  onClick={togglePlay}
                  className="rounded-md bg-teal-600 hover:bg-teal-500 px-2 py-0.5 text-[11px] font-semibold text-white transition-colors cursor-pointer"
                >
                  {isPlaying ? '⏸ 暂停' : '▶ 自动播放'}
                </button>
              </div>
              <input
                type="range"
                aria-label="时间进度"
                min={1}
                max={12}
                step={1}
                value={progressStep}
                onChange={(e) => {
                  setIsPlaying(false);
                  setProgressStep(Number(e.target.value));
                }}
                className="w-full accent-teal-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>09:30（刚开盘）</span>
                <span>09:35（已定型）</span>
              </div>
            </div>

            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-300 font-medium">
                  你的止损价（100 买入）
                </span>
                <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                  {stopLoss.toFixed(1)} 元
                </span>
              </div>
              <input
                type="range"
                min={94.5}
                max={99.0}
                step={0.5}
                value={stopLoss}
                onChange={(e) => setStopLoss(Number(e.target.value))}
                className="w-full accent-rose-500 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>94.5（宽止损）</span>
                <span>99.0（紧止损）</span>
              </div>
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-300 font-medium">
                  你的止盈价（100 买入）
                </span>
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  {takeProfit.toFixed(1)} 元
                </span>
              </div>
              <input
                type="range"
                min={101.0}
                max={105.5}
                step={0.5}
                value={takeProfit}
                onChange={(e) => setTakeProfit(Number(e.target.value))}
                className="w-full accent-emerald-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>101.0（早落袋）</span>
                <span>105.5（格局大）</span>
              </div>
            </label>
          </div>

          {/* Two side-by-side SVGs */}
          <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-3.5">
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  真实发生了什么：5 分钟逐笔成交路径
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  {visibleTicks[0].time} → {visibleTicks[visibleTicks.length - 1].time}
                </span>
              </div>
              <svg viewBox="0 0 350 220" className="w-full h-auto select-none">
                {[105, 103, 100, 95].map((p) => {
                  const y = priceToY(p);
                  return (
                    <g key={p}>
                      <line
                        x1={32}
                        y1={y}
                        x2={336}
                        y2={y}
                        stroke="currentColor"
                        className="text-slate-200 dark:text-slate-800"
                        strokeDasharray={p === 100 ? '0' : '3 3'}
                        strokeWidth={p === 100 ? 1.2 : 1}
                      />
                      <text
                        x={28}
                        y={y + 3}
                        textAnchor="end"
                        className="fill-slate-400 text-[9px] font-mono"
                      >
                        {p}
                      </text>
                    </g>
                  );
                })}

                <line
                  x1={32}
                  y1={priceToY(takeProfit)}
                  x2={336}
                  y2={priceToY(takeProfit)}
                  stroke="#10b981"
                  strokeDasharray="4 3"
                  strokeWidth={1.3}
                />
                <text
                  x={334}
                  y={priceToY(takeProfit) - 4}
                  textAnchor="end"
                  fill="#10b981"
                  className="text-[9px] font-semibold"
                >
                  止盈 {takeProfit.toFixed(1)}
                </text>

                <line
                  x1={32}
                  y1={priceToY(stopLoss)}
                  x2={336}
                  y2={priceToY(stopLoss)}
                  stroke="#f43f5e"
                  strokeDasharray="4 3"
                  strokeWidth={1.3}
                />
                <text
                  x={334}
                  y={priceToY(stopLoss) + 11}
                  textAnchor="end"
                  fill="#f43f5e"
                  className="text-[9px] font-semibold"
                >
                  止损 {stopLoss.toFixed(1)}
                </text>

                {visibleTicks.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#0ea5e9"
                    strokeWidth={2.4}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={linePoints}
                  />
                )}

                {visibleTicks.map((t, idx) => {
                  const x = 36 + (idx / (preset.ticks.length - 1)) * 288;
                  const y = priceToY(t.price);
                  const isHit = tradeOutcome.hitStep === t.step;
                  const isLast = idx === visibleTicks.length - 1;
                  return (
                    <g key={t.step}>
                      <circle
                        cx={x}
                        cy={y}
                        r={isHit ? 5.2 : isLast ? 4.2 : 2.8}
                        fill={
                          isHit
                            ? tradeOutcome.status === 'stopped'
                              ? '#f43f5e'
                              : '#10b981'
                            : isLast
                              ? '#0284c7'
                              : '#38bdf8'
                        }
                        stroke="#ffffff"
                        strokeWidth={1.2}
                      />
                      {isHit && (
                        <text
                          x={x}
                          y={tradeOutcome.status === 'stopped' ? y + 14 : y - 9}
                          textAnchor="middle"
                          fill={tradeOutcome.status === 'stopped' ? '#f43f5e' : '#10b981'}
                          className="text-[9px] font-bold"
                        >
                          {tradeOutcome.status === 'stopped' ? '先触发止损' : '先触发止盈'}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-3.5">
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  软件画出的结果：单根 K 线
                </span>
                <span
                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                    isUp ? palette.upBg : palette.downBg
                  }`}
                >
                  {isUp ? '阳线（收 ≥ 开）' : '阴线（收 < 开）'}
                  {!isFinished ? ' · 变动中' : ' · 已定型'}
                </span>
              </div>

              <svg viewBox="0 0 260 220" className="w-full h-auto select-none">
                {[105, 100, 95].map((p) => (
                  <line
                    key={p}
                    x1={16}
                    y1={priceToY(p)}
                    x2={246}
                    y2={priceToY(p)}
                    stroke="currentColor"
                    className="text-slate-200 dark:text-slate-800"
                    strokeDasharray="3 3"
                  />
                ))}

                <line
                  x1={92}
                  y1={priceToY(candle.high)}
                  x2={92}
                  y2={priceToY(candle.low)}
                  stroke={isUp ? palette.upStroke : palette.downStroke}
                  strokeWidth={2.6}
                  strokeLinecap="round"
                />

                <rect
                  x={72}
                  y={priceToY(Math.max(candle.open, candle.close))}
                  width={40}
                  height={Math.max(4, Math.abs(priceToY(candle.open) - priceToY(candle.close)))}
                  rx={3}
                  fill={isUp ? palette.upFill : palette.downFill}
                  stroke={isUp ? palette.upStroke : palette.downStroke}
                  strokeWidth={1.5}
                />

                {(() => {
                  const bodyTop = Math.max(candle.open, candle.close);
                  const bodyBot = Math.min(candle.open, candle.close);
                  const topTag = isUp ? '收 C' : '开 O';
                  const botTag = isUp ? '开 O' : '收 C';
                  const sameTop = Math.abs(candle.high - bodyTop) < 0.05;
                  const sameBot = Math.abs(bodyBot - candle.low) < 0.05;
                  const sameBody = Math.abs(bodyTop - bodyBot) < 0.05;
                  const allSame = sameTop && sameBot && sameBody;
                  if (allSame) {
                    return (
                      <>
                        <line
                          x1={114}
                          y1={priceToY(candle.open)}
                          x2={132}
                          y2={priceToY(candle.open)}
                          stroke="#94a3b8"
                          strokeDasharray="2 2"
                        />
                        <text
                          x={136}
                          y={priceToY(candle.open) + 3}
                          className="fill-slate-700 dark:fill-slate-200 text-[10px] font-mono font-semibold"
                        >
                          O/H/L/C = {candle.open.toFixed(1)}
                        </text>
                      </>
                    );
                  }
                  return (
                    <>
                      <line
                        x1={sameTop ? 114 : 98}
                        y1={priceToY(candle.high)}
                        x2={132}
                        y2={priceToY(candle.high)}
                        stroke="#94a3b8"
                        strokeDasharray="2 2"
                      />
                      <text
                        x={136}
                        y={priceToY(candle.high) + 3}
                        className="fill-slate-700 dark:fill-slate-200 text-[10px] font-mono font-semibold"
                      >
                        {sameTop
                          ? `高/${topTag} = ${candle.high.toFixed(1)}`
                          : `高 H = ${candle.high.toFixed(1)}`}
                      </text>

                      {!sameTop && (
                        <>
                          <line
                            x1={114}
                            y1={priceToY(bodyTop)}
                            x2={132}
                            y2={priceToY(bodyTop)}
                            stroke="#94a3b8"
                            strokeDasharray="2 2"
                          />
                          <text
                            x={136}
                            y={priceToY(bodyTop) + 3}
                            className="fill-slate-700 dark:fill-slate-200 text-[10px] font-mono"
                          >
                            {sameBody
                              ? `开/收 = ${bodyTop.toFixed(1)}`
                              : `${topTag} = ${bodyTop.toFixed(1)}`}
                          </text>
                        </>
                      )}

                      {!sameBot && !sameBody && (
                        <>
                          <line
                            x1={114}
                            y1={priceToY(bodyBot)}
                            x2={132}
                            y2={priceToY(bodyBot)}
                            stroke="#94a3b8"
                            strokeDasharray="2 2"
                          />
                          <text
                            x={136}
                            y={priceToY(bodyBot) + 3}
                            className="fill-slate-700 dark:fill-slate-200 text-[10px] font-mono"
                          >
                            {`${botTag} = ${bodyBot.toFixed(1)}`}
                          </text>
                        </>
                      )}

                      <line
                        x1={sameBot ? 114 : 98}
                        y1={priceToY(candle.low)}
                        x2={132}
                        y2={priceToY(candle.low)}
                        stroke="#94a3b8"
                        strokeDasharray="2 2"
                      />
                      <text
                        x={136}
                        y={priceToY(candle.low) + 3}
                        className="fill-slate-700 dark:fill-slate-200 text-[10px] font-mono font-semibold"
                      >
                        {sameBot
                          ? `低/${botTag} = ${candle.low.toFixed(1)}`
                          : `低 L = ${candle.low.toFixed(1)}`}
                      </text>
                    </>
                  );
                })()}

                {upperWick > 0.05 && (
                  <text
                    x={64}
                    y={priceToY((candle.high + Math.max(candle.open, candle.close)) / 2) + 3}
                    textAnchor="end"
                    className="fill-slate-500 dark:fill-slate-400 text-[9px]"
                  >
                    上影 {upperWick.toFixed(1)}
                  </text>
                )}
                <text
                  x={64}
                  y={priceToY((candle.open + candle.close) / 2) + 3}
                  textAnchor="end"
                  className="fill-slate-700 dark:fill-slate-200 text-[9px] font-semibold"
                >
                  实体 {bodySize.toFixed(1)}
                </text>
                {lowerWick > 0.05 && (
                  <text
                    x={64}
                    y={priceToY((Math.min(candle.open, candle.close) + candle.low) / 2) + 3}
                    textAnchor="end"
                    className="fill-slate-500 dark:fill-slate-400 text-[9px]"
                  >
                    下影 {lowerWick.toFixed(1)}
                  </text>
                )}
              </svg>
            </div>
          </div>

          {/* OHLCV Readout */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {[
              { label: '开盘价 O', val: candle.open.toFixed(1) },
              { label: '最高价 H', val: candle.high.toFixed(1) },
              { label: '最低价 L', val: candle.low.toFixed(1) },
              { label: '收盘价 C', val: candle.close.toFixed(1) },
              { label: '成交量 V', val: `${candle.volume} 股` },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-3 py-2"
              >
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.label}</div>
                <div className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {item.val}
                </div>
              </div>
            ))}
          </div>

          {/* Outcome Alert */}
          <div
            className={`rounded-xl border px-4 py-3 text-xs leading-relaxed ${
              tradeOutcome.status === 'stopped'
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                : tradeOutcome.status === 'profit'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
            }`}
          >
            <div className="font-bold mb-1">
              {tradeOutcome.status === 'stopped'
                ? '结果：触发止损出局（亏钱）'
                : tradeOutcome.status === 'profit'
                  ? '结果：触发止盈落袋（赚钱）'
                  : '结果：当前仍持仓中'}
            </div>
            <p className="m-0!">{tradeOutcome.text}</p>
            {isFinished && (
              <p className="m-0! mt-1.5 opacity-85">
                <strong>试着切换「路径 A」和「路径 B」：</strong>
                左边盈亏完全相反，但右边的 K 线（O=100、H=105、L=95、C=103、V=1200）<strong>分毫不差</strong>。
              </p>
            )}
          </div>
        </div>
      )}

      {mode === 'timeframe' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-600 dark:text-slate-300">
              同一段 5 分钟真实成交：切换周期，看 K 线和成交量怎么“折叠”
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setTimeframeView('1m')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer border transition-colors ${
                  timeframeView === '1m'
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                1 分钟周期（5 根）
              </button>
              <button
                type="button"
                onClick={() => {
                  setTimeframeView('5m');
                  setDone((prev) => (prev.timeframeFolded ? prev : { ...prev, timeframeFolded: true }));
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer border transition-colors ${
                  timeframeView === '5m'
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                5 分钟周期（合并为 1 根）
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-4">
            <svg viewBox="0 0 540 265" className="w-full h-auto select-none">
              {[105, 102, 100, 98, 95].map((p) => {
                const y = priceToY(p, 16, 155);
                return (
                  <g key={p}>
                    <line
                      x1={38}
                      y1={y}
                      x2={520}
                      y2={y}
                      stroke="currentColor"
                      className="text-slate-200 dark:text-slate-800"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={32}
                      y={y + 3}
                      textAnchor="end"
                      className="fill-slate-400 text-[9px] font-mono"
                    >
                      {p}
                    </text>
                  </g>
                );
              })}

              <line
                x1={38}
                y1={182}
                x2={520}
                y2={182}
                stroke="currentColor"
                className="text-slate-300 dark:text-slate-700"
              />
              <text x={32} y={196} textAnchor="end" className="fill-slate-400 text-[9px]">
                量
              </text>

              {timeframeView === '1m' ? (
                ONE_MIN_CANDLES.map((c, idx) => {
                  const cx = 88 + idx * 92;
                  const up = c.close >= c.open;
                  const fill = up ? palette.upFill : palette.downFill;
                  const stroke = up ? palette.upStroke : palette.downStroke;
                  const topY = priceToY(Math.max(c.open, c.close), 16, 155);
                  const botY = priceToY(Math.min(c.open, c.close), 16, 155);
                  const volH = (c.volume / 500) * 52;
                  const isSel = selectedMinute === idx;
                  return (
                    <g
                      key={c.label}
                      onClick={() => setSelectedMinute(idx)}
                      className="cursor-pointer"
                    >
                      {isSel && (
                        <rect
                          x={cx - 32}
                          y={10}
                          width={64}
                          height={244}
                          rx={8}
                          fill="#0ea5e9"
                          fillOpacity={0.08}
                          stroke="#0ea5e9"
                          strokeOpacity={0.35}
                        />
                      )}
                      <line
                        x1={cx}
                        y1={priceToY(c.high, 16, 155)}
                        x2={cx}
                        y2={priceToY(c.low, 16, 155)}
                        stroke={stroke}
                        strokeWidth={2.2}
                      />
                      <rect
                        x={cx - 16}
                        y={topY}
                        width={32}
                        height={Math.max(4, botY - topY)}
                        rx={2.5}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={1.2}
                      />
                      <rect
                        x={cx - 14}
                        y={240 - volH}
                        width={28}
                        height={volH}
                        rx={2}
                        fill={fill}
                        fillOpacity={0.65}
                      />
                      <text
                        x={cx}
                        y={254}
                        textAnchor="middle"
                        className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                      >
                        {c.label}
                      </text>
                    </g>
                  );
                })
              ) : (
                (() => {
                  const cx = 278;
                  const up = fiveMinAgg.close >= fiveMinAgg.open;
                  const fill = up ? palette.upFill : palette.downFill;
                  const stroke = up ? palette.upStroke : palette.downStroke;
                  const topY = priceToY(Math.max(fiveMinAgg.open, fiveMinAgg.close), 16, 155);
                  const botY = priceToY(Math.min(fiveMinAgg.open, fiveMinAgg.close), 16, 155);
                  return (
                    <g>
                      <line
                        x1={cx}
                        y1={priceToY(fiveMinAgg.high, 16, 155)}
                        x2={cx}
                        y2={priceToY(fiveMinAgg.low, 16, 155)}
                        stroke={stroke}
                        strokeWidth={3}
                      />
                      <rect
                        x={cx - 32}
                        y={topY}
                        width={64}
                        height={Math.max(6, botY - topY)}
                        rx={4}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={1.5}
                      />
                      <rect
                        x={cx - 28}
                        y={188}
                        width={56}
                        height={52}
                        rx={3}
                        fill={fill}
                        fillOpacity={0.7}
                      />
                      <text
                        x={cx}
                        y={254}
                        textAnchor="middle"
                        className="fill-slate-600 dark:fill-slate-300 text-[10px] font-semibold"
                      >
                        09:30–09:35（5 分钟合并 · 总量 {fiveMinAgg.volume} 股）
                      </text>
                      <text
                        x={cx + 46}
                        y={priceToY(fiveMinAgg.high, 16, 155) + 4}
                        className="fill-slate-600 dark:fill-slate-300 text-[10px] font-mono"
                      >
                        高 = 5 根最高 ({fiveMinAgg.high.toFixed(1)})
                      </text>
                      <text
                        x={cx + 46}
                        y={priceToY(fiveMinAgg.low, 16, 155) + 4}
                        className="fill-slate-600 dark:fill-slate-300 text-[10px] font-mono"
                      >
                        低 = 5 根最低 ({fiveMinAgg.low.toFixed(1)})
                      </text>
                    </g>
                  );
                })()
              )}
            </svg>
          </div>

          {timeframeView === '1m' ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-800 dark:text-slate-100">
                  已选中 {activeMinCandle.label}（点击上方任意 1 分钟 K 线切换）
                </span>
                <span className="font-mono text-slate-600 dark:text-slate-300">
                  O {activeMinCandle.open.toFixed(1)} · H {activeMinCandle.high.toFixed(1)} · L{' '}
                  {activeMinCandle.low.toFixed(1)} · C {activeMinCandle.close.toFixed(1)} · 量{' '}
                  {activeMinCandle.volume}
                </span>
              </div>
              <p className="m-0! text-slate-500 dark:text-slate-400">
                盘面解读：{activeMinCandle.note}
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3.5 text-xs text-sky-900 dark:text-sky-200 leading-relaxed">
              <strong>周期合并铁律：</strong>
              5 根 1 分钟 K 线压成 1 根 5 分钟 K 线时，只保留
              <strong>第 1 根的开盘价（100.0）</strong>、<strong>全部 5 根里的最高价（105.0）</strong>、
              <strong>最低价（95.0）</strong>、<strong>最后一根的收盘价（103.0）</strong>，以及
              <strong>5 根成交量相加（1,200 股）</strong>。
            </div>
          )}
        </div>
      )}

      {mode === 'archetypes' && (
        <div className="space-y-4">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            点击下面 4 种最常见的 K 线长相，看清<strong>这根蜡烛里刚刚发生了什么多空博弈</strong>（记住：它只描述过去，不是算命公式）：
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {ARCHETYPES.map((a) => {
              const up = a.close >= a.open;
              const fill = up ? palette.upFill : palette.downFill;
              const stroke = up ? palette.upStroke : palette.downStroke;
              const selected = a.id === activeArchetype.id;
              const topY = priceToY(Math.max(a.open, a.close), 12, 92);
              const botY = priceToY(Math.min(a.open, a.close), 12, 92);
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    setSelectedArchetypeId(a.id);
                    setDone((prev) =>
                      prev.archetypes.includes(a.id)
                        ? prev
                        : { ...prev, archetypes: [...prev.archetypes, a.id] },
                    );
                  }}
                  className={`rounded-xl border p-3 text-center transition-all cursor-pointer ${
                    selected
                      ? 'border-violet-500/60 bg-violet-500/10 shadow-xs'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <svg viewBox="0 0 80 116" className="mx-auto h-24 w-16 select-none">
                    <line
                      x1={40}
                      y1={priceToY(a.high, 12, 92)}
                      x2={40}
                      y2={priceToY(a.low, 12, 92)}
                      stroke={stroke}
                      strokeWidth={2.4}
                      strokeLinecap="round"
                    />
                    <rect
                      x={26}
                      y={topY}
                      width={28}
                      height={Math.max(3, botY - topY)}
                      rx={2}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={1.3}
                    />
                  </svg>
                  <div className="text-xs font-bold text-slate-900 dark:text-white mt-1">
                    {a.name}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {a.badge}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="rounded-xl border border-violet-500/30 bg-violet-500/8 p-4 text-xs space-y-2 leading-relaxed">
            <div className="font-bold text-slate-900 dark:text-white">
              {activeArchetype.name}（{activeArchetype.badge}）
            </div>
            <p className="m-0! text-slate-700 dark:text-slate-200">
              <strong>刚刚发生了什么：</strong>
              {activeArchetype.whatHappened}
            </p>
            <p className="m-0! text-violet-800 dark:text-violet-300">
              <strong>量化祛魅提醒：</strong>
              {activeArchetype.quantWarning}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
