import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act, click, document, mount, progress, setSlider, text, window } from './ui-harness.mjs';

test('CandlestickLab prices a gap at the first observed crossing, not the trigger', () => {
  mount('labs/CandlestickLab');
  setSlider('止损价', 96.5);
  setSlider('时间进度', 2);
  assert.doesNotMatch(text(), /模拟成交/);
  setSlider('时间进度', 3);
  assert.match(text(), /96\.5 元.*95\.0 元模拟成交，亏损 5\.0%/);
  click('路径 B');
  setSlider('时间进度', 12);
  assert.match(text(), /105\.0 元模拟成交，收益 \+5\.0%/);
});

test('CandlestickLab requires all three lesson experiments including completed playback', () => {
  mount('labs/CandlestickLab');
  click('实验二');
  click('5 分钟周期');
  click('实验三');
  for (const name of ['光头光脚大阳线', '长上影线', '长下影线', '十字星']) click(name);
  click('实验一');
  click('路径 A');
  click('路径 B');
  assert.deepEqual(progress.loadProgress().completedLabs, []);

  let intervalCb = null;
  const originalSetInterval = window.setInterval;
  const originalClearInterval = window.clearInterval;
  window.setInterval = (fn) => {
    intervalCb = fn;
    return 1;
  };
  window.clearInterval = () => {};
  try {
    click('▶ 自动播放');
    for (let i = 0; i < 12; i++) act(() => intervalCb?.());
  } finally {
    window.setInterval = originalSetInterval;
    window.clearInterval = originalClearInterval;
  }
  assert.deepEqual(progress.loadProgress().completedLabs, ['00d-candlestick-kline']);
});

test('LedgerReconcileLab: ledger walkthrough conserves equity under replay and repricing', () => {
  mount('labs/LedgerReconcileLab');
  click('买 10 @ 100');
  click('买 10 @ 102');
  click('卖 15');
  click('重放');
  assert.match(text(), /100033\.00.*100033\.00/);
  click('切换 Mark');
  assert.match(text(), /100063\.00/);
});

test('LedgerReconcileLab: displays cumulative Fees KPI', () => {
  mount('labs/LedgerReconcileLab');
  assert.match(text(), /累计费用 Fees = 0\.00/);
  click('买 10 @ 100');
  assert.match(text(), /¥2\.0/);
  click('买 10 @ 102');
  assert.match(text(), /¥4\.0/);
  click('卖 15');
  assert.match(text(), /¥7\.0/);
});

test('LedgerReconcileLab: ledger conserves fractional allocations through full closes and both reversals', () => {
  mount('labs/LedgerReconcileLab');
  let cash = 100000,
    position = 0;
  for (const [lots, price, fee] of [
    [10, 100, 2],
    [10, 102, 2],
    [10, 100, 2],
    [-15, 104, 3],
    [-15, 104, 3],
    [-15, 104, 3],
    [10, 102, 2],
    [10, 100, 2],
    [-15, 104, 3],
  ]) {
    click(lots < 0 ? '卖 15' : `买 10 @ ${price}`);
    cash -= lots * price + fee;
    position += lots;
    assert.ok(text().includes('守恒闭环通过'));
    const expected = (cash + position * 100).toFixed(2);
    assert.deepEqual(
      [...document.querySelectorAll('strong')].slice(-2).map((el) => el.textContent),
      [expected, expected],
    );
  }
});
