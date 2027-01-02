import { useEffect, useMemo, useState } from 'react';
import { markLabComplete } from '../../lib/progress';
import { usePlayback } from '../../lib/usePlayback';
import { ARCHETYPES, PATH_PRESETS, candlePalette } from './candlestick/model';
import PathMode from './candlestick/PathMode';
import TimeframeMode from './candlestick/TimeframeMode';
import ArchetypeMode from './candlestick/ArchetypeMode';

export default function CandlestickLab() {
  const [mode, setMode] = useState<'path-hiding' | 'timeframe' | 'archetypes'>('path-hiding');
  const [pathId, setPathId] = useState<'dip-first' | 'rally-first'>('dip-first');
  const [colorScheme, setColorScheme] = useState<'cn' | 'intl'>('intl');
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
  const playback = usePlayback(preset.ticks.length);
  const { finished, pause } = playback;
  const palette = useMemo(() => candlePalette(colorScheme), [colorScheme]);
  useEffect(() => {
    if (finished) setDone(prev => prev.pathPlayed ? prev : { ...prev, pathPlayed: true });
  }, [finished]);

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
            pause();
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
            pause();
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
        <PathMode palette={palette} setDone={setDone} preset={preset} setPathId={setPathId}
          playback={playback} stopLoss={stopLoss} setStopLoss={setStopLoss}
          takeProfit={takeProfit} setTakeProfit={setTakeProfit} />
      )}
      {mode === 'timeframe' && (
        <TimeframeMode palette={palette} setDone={setDone}
          timeframeView={timeframeView} setTimeframeView={setTimeframeView}
          selectedMinute={selectedMinute} setSelectedMinute={setSelectedMinute} />
      )}
      {mode === 'archetypes' && (
        <ArchetypeMode palette={palette} setDone={setDone}
          selectedArchetypeId={selectedArchetypeId} setSelectedArchetypeId={setSelectedArchetypeId} />
      )}
    </div>
  );
}
