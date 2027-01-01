export interface TickPoint {
  step: number;
  time: string;
  price: number;
  volume: number;
  minuteIdx: number;
}

export interface Candle {
  label: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  note?: string;
}

export function computeOhlcv(ticks: TickPoint[]): Candle {
  if (!ticks.length) throw Error('Cannot aggregate empty ticks');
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

export function aggregateCandles(candles: Candle[]): Candle {
  if (!candles.length) throw Error('Cannot aggregate empty candles');
  return {
    label: '5 分钟合并 K 线',
    open: candles[0].open,
    high: Math.max(...candles.map((c) => c.high)),
    low: Math.min(...candles.map((c) => c.low)),
    close: candles[candles.length - 1].close,
    volume: candles.reduce((sum, c) => sum + c.volume, 0),
  };
}
