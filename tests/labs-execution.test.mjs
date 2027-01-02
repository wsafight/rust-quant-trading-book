import assert from 'node:assert/strict';
import { test } from 'node:test';
import { click, document, mount, progress, setSlider, text } from './ui-harness.mjs';

test('AdverseSelectionLab: fill probability obeys price-time priority (never increases toward queue tail)', () => {
  mount('labs/AdverseSelectionLab');
  setSlider('信息流毒性', 90);
  setSlider('撤单延迟', 250);
  setSlider('排队位置', 0);
  const readFillPct = () => Number(text().match(/挂单成交率(\d+\.\d+)%/)?.[1]);
  const readToxicShare = () => Number(text().match(/成交中“有毒”占比(\d+\.\d+)%/)?.[1]);
  const fillFront = readFillPct();
  const toxicFront = readToxicShare();
  setSlider('排队位置', 100);
  const fillBack = readFillPct();
  const toxicBack = readToxicShare();
  assert.ok(fillBack <= fillFront, `Expected fillBack (${fillBack}) <= fillFront (${fillFront})`);
  assert.ok(toxicBack > toxicFront, `Expected toxicBack (${toxicBack}) > toxicFront (${toxicFront})`);
});

test('BacktestModelsLab: Touch >= L2Queue >= TradeThrough monotonic ordering across queueAhead', () => {
  mount('labs/BacktestModelsLab');
  for (const queueAhead of [0, 14, 40]) {
    setSlider('前方排队量', queueAhead);
    const nums = [...text().matchAll(/([+-]?\d+)% 区间/g)].map((m) => Number(m[1]));
    assert.equal(nums.length, 3);
    const [touch, l2, through] = nums;
    assert.ok(
      touch >= l2 && l2 >= through,
      `Expected Touch(${touch}) >= L2Queue(${l2}) >= TradeThrough(${through}) at queueAhead=${queueAhead}`,
    );
  }
});

test('BacktestModelsLab: default L2Queue is slightly positive and turns negative above 50ms latency', () => {
  mount('labs/BacktestModelsLab');
  const readL2 = () => [...text().matchAll(/([+-]?\d+)% 区间/g)].map((m) => Number(m[1]))[1];
  const l2Default = readL2();
  assert.ok(l2Default > 0 && l2Default < 15, `Expected slightly positive default L2Queue, got ${l2Default}%`);
  setSlider('往返网络延迟', 60);
  assert.ok(readL2() < 0, `Expected L2Queue to turn negative at 60ms latency, got ${readL2()}%`);
});

test('ExecutionSplitLab: exact integer conservation & highlighted winner badge', () => {
  mount('labs/ExecutionSplitLab');
  setSlider('父单总量', 200);
  setSlider('拆分批次数', 7);
  assert.match(text(), /最低 IS/);
  const sliceQtyNodes = [...document.querySelectorAll('span.font-mono')].filter((el) =>
    /^\d+$/.test(el.textContent?.trim() ?? ''),
  );
  const vwapSum = sliceQtyNodes.slice(-7).reduce((acc, el) => acc + Number(el.textContent), 0);
  assert.equal(vwapSum, 200);
});

test('ExecutionSplitLab: volume mismatch toggle lets TWAP beat VWAP', () => {
  mount('labs/ExecutionSplitLab');
  assert.match(text(), /当前最低执行落差（IS）：VWAP 跟量拆单/);
  click('模拟量曲线预测失准');
  assert.match(text(), /当前最低执行落差（IS）：TWAP 均匀拆单/);
});

test('ExecutionSplitLab: Almgren-Chriss U-shaped cost curve with interior optimum around 3-5 slices', () => {
  mount('labs/ExecutionSplitLab');
  setSlider('父单总量', 200);
  setSlider('基准窗价格漂移', 24);
  const readTwapIs = () => Number(text().match(/TWAP（等量 \d+ 批）(?:最低 IS)?\+?(\d+\.\d+)\s*bps/)?.[1]);
  setSlider('拆分批次数', 2);
  const is2 = readTwapIs();
  setSlider('拆分批次数', 4);
  const is4 = readTwapIs();
  setSlider('拆分批次数', 12);
  const is12 = readTwapIs();
  assert.ok(
    is4 < is2 && is4 < is12,
    `Expected U-shaped IS optimum: is4(${is4}) < is2(${is2}) & is12(${is12})`,
  );
});

test('InventorySkewLab: default inventory +2 starts non-crossing and uses 元 (no $)', () => {
  mount('labs/InventorySkewLab');
  assert.doesNotMatch(text(), /穿价提示/);
  assert.doesNotMatch(text(), /\$/);
  setSlider('当前库存', 8);
  assert.match(text(), /穿价提示/);
});

test('OfiAlphaLab: statistical mechanism IC depends on latency (does not collapse to 0 on a single zero-OFI tick), while net edge holds', () => {
  mount('labs/OfiAlphaLab');
  setSlider('买一新增挂单', 10);
  setSlider('买一撤单/被吃', 10);
  setSlider('卖一撤单/被扫', 10);
  setSlider('卖一新增压单', 10);
  assert.doesNotMatch(text(), /剩余信号 IC（随延迟衰减）0\.000/);
  assert.match(text(), /HOLD（扣费后无正期望）/);
});

test('OrderBookLab: order-book walkthrough uses executed quantity and requires all tasks', () => {
  mount('labs/OrderBookLab');
  click('小单 5');
  click('大单 60');
  assert.match(text(), /100\.303/);
  assert.match(text(), /15\.20 元/);
  assert.deepEqual(progress.loadProgress().completedLabs, []);
  click('极端行情');
  assert.match(text(), /102\.220/);
  assert.match(text(), /9 手 未成交/);
  assert.deepEqual(progress.loadProgress().completedLabs, ['lab-order-book']);
});
