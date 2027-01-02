import { useMemo } from 'react';
import { computeOhlcv } from '../../../lib/candles';
import type { usePlayback } from '../../../lib/usePlayback';
import { linearScale } from '../../../lib/chart';
import { PATH_PRESETS, priceToY, type ModeProps, type PathPreset } from './model';

interface Props extends ModeProps {
  preset: PathPreset;
  setPathId: (id: PathPreset['id']) => void;
  playback: ReturnType<typeof usePlayback>;
  stopLoss: number;
  setStopLoss: (price: number) => void;
  takeProfit: number;
  setTakeProfit: (price: number) => void;
}

export default function PathMode({
  palette, preset, setPathId, playback, stopLoss, setStopLoss, takeProfit, setTakeProfit, setDone,
}: Props) {
  const { isPlaying, progressStep, togglePlay, pause, seek } = playback;
  const visibleTicks = useMemo(() => preset.ticks.slice(0, progressStep), [preset, progressStep]);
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
          text: `在第 ${t.step} 笔（${t.time}）先触及止损线 ${stopLoss.toFixed(1)} 元，按该笔 ${t.price.toFixed(1)} 元模拟成交，亏损 ${(((entry - t.price) / entry) * 100).toFixed(1)}%。止损触发价不保证成交价。`,
        };
      }
      if (t.price >= takeProfit) {
        return {
          status: 'profit' as const,
          hitStep: t.step,
          text: `在第 ${t.step} 笔（${t.time}）先触及止盈线 ${takeProfit.toFixed(1)} 元，按该笔 ${t.price.toFixed(1)} 元模拟成交，收益 +${(((t.price - entry) / entry) * 100).toFixed(1)}%。`,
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

  const tickX = linearScale(0, preset.ticks.length - 1, 36, 324);
  const linePoints = visibleTicks
    .map((t, idx) => {
      const x = tickX(idx);
      const y = priceToY(t.price);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const upperWick = candle.high - Math.max(candle.open, candle.close);
  const bodySize = Math.abs(candle.close - candle.open);
  const lowerWick = Math.min(candle.open, candle.close) - candle.low;

  return (
    <div className="space-y-4">
      {/* Path Switcher */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {PATH_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => {
              pause();
              if (p.id === preset.id) return;
              setPathId(p.id);
              setDone((prev) => (prev.pathSwitched ? prev : { ...prev, pathSwitched: true }));
            }}
            className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
              preset.id === p.id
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
              时间进度（{progressStep}/{preset.ticks.length}）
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
            max={preset.ticks.length}
            step={1}
            value={progressStep}
            onChange={(e) => {
              seek(Number(e.target.value));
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
            aria-label="止损价"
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
            aria-label="止盈价"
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
              const x = tickX(idx);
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
            默认止损止盈下，两条路径的盈亏方向相反，但右边的 K 线（O=100、H=105、L=95、C=103、V=1200）<strong>分毫不差</strong>。
          </p>
        )}
      </div>
    </div>
  );
}
