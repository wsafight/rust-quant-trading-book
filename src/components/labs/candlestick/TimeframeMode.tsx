import { aggregateCandles } from '../../../lib/candles';
import { ONE_MIN_CANDLES, priceToY, type ModeProps } from './model';

const fiveMinAgg = aggregateCandles(ONE_MIN_CANDLES);

interface Props extends ModeProps {
  timeframeView: '1m' | '5m';
  setTimeframeView: (view: '1m' | '5m') => void;
  selectedMinute: number;
  setSelectedMinute: (index: number) => void;
}

export default function TimeframeMode({
  palette, timeframeView, setTimeframeView, selectedMinute, setSelectedMinute, setDone,
}: Props) {
  const activeMinCandle = ONE_MIN_CANDLES[selectedMinute] ?? ONE_MIN_CANDLES[0];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-600 dark:text-slate-300">
          同一段 5 分钟模拟成交：切换周期，看 K 线和成交量怎么“折叠”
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
  );
}
