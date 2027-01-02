import type { TickPoint, Candle } from '../../../lib/candles';
import type { Dispatch, SetStateAction } from 'react';

export interface PathPreset {
  id: 'dip-first' | 'rally-first';
  label: string;
  shortTag: string;
  ticks: TickPoint[];
}

// Both paths share identical full-window OHLCV:
// Open = 100.0, High = 105.0, Low = 95.0, Close = 103.0, Total Volume = 1200
export const PATH_PRESETS: PathPreset[] = [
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

export const ONE_MIN_CANDLES: Candle[] = [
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

export const ARCHETYPES: Archetype[] = [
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

export interface ModeProps {
  palette: ReturnType<typeof candlePalette>;
  setDone: Dispatch<SetStateAction<{
    pathPlayed: boolean;
    pathSwitched: boolean;
    timeframeFolded: boolean;
    archetypes: string[];
  }>>;
}

export function candlePalette(colorScheme: 'cn' | 'intl') {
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
}

export const priceToY = (price: number, top = 18, height = 184) =>
  top + ((106.5 - price) / 13) * height;
