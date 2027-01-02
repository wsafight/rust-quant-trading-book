import assert from 'node:assert/strict';
import { test } from 'node:test';
import { click, document, mount, progress, setSlider, slider, text } from './ui-harness.mjs';

test('AssetClassesLab: rate-hike scenario exhibits negative bond return', () => {
  mount('labs/AssetClassesLab');
  click('加息双杀');
  assert.match(text(), /-8\.5%/);
});

test('CallSpreadLab: renders interactive SVG payoff chart and marks completion on slide', () => {
  mount('labs/CallSpreadLab');
  assert.ok(document.querySelectorAll('svg').length >= 1);
  assert.match(text(), /K₁=100/);
  setSlider('标的到期价 S', 108);
  assert.match(text(), /\+5\.00/);
  assert.deepEqual(progress.loadProgress().completedLabs, ['20c-vertical-call-spread']);
});

test('EtfArbitrageLab: lesson examples and boundary values', () => {
  mount('labs/EtfArbitrageLab');
  assert.match(text(), /1\.140 元（溢价 \+14\.0%）/);
  assert.match(text(), /14% 的空气溢价/);
  assert.match(text(), /-11\.9%/);
  click('模拟公告');
  assert.match(text(), /1\.004 元（溢价 \+0\.4%）/);
  assert.match(text(), /立刻亏掉 ¥11,?930（-11\.9%）/);
  click('申购通道畅通');
  assert.match(text(), /把溢价压回 ~0\.4% 以内/);
  assert.ok(progress.loadProgress().completedLabs.includes('05c-etf-arbitrage'));
});

test('MarketBasicsLab: lesson examples and boundary values', () => {
  mount('labs/MarketBasicsLab');
  assert.match(text(), /平均每斤花了 100\.24 元/);
  setSlider('买多少斤', 60);
  assert.match(text(), /平均每斤花了 100\.45 元.*\+0\.35 元\/斤/);
  click('限价单（封顶出价）');
  assert.match(text(), /你挂了「最多出 100\.0 元」的限价单/);
  assert.ok(progress.loadProgress().completedLabs.includes('00a-market-basics'));
});

test('MarketBasicsLab supports exceeding total ask depth (88) with partial fill notice', () => {
  mount('labs/MarketBasicsLab');
  setSlider('买多少斤', 100);
  assert.match(text(), /合计只有 88 斤已被你扫空/);
  assert.match(text(), /剩下 12 斤因流动性不足未能成交/);
});

test('MarketRulesLab: A-share T+1 caps 20 days at 19 round trips and does not claim stop-loss breach when drop < stop', () => {
  mount('labs/MarketRulesLab');
  setSlider('价格冲击幅度', 4);
  setSlider('自动止损线', 9);
  assert.match(text(), /尚未触及 -9% 止损线/);
  assert.doesNotMatch(text(), /跌破 -9% 止损线/);
  click('情景 B');
  assert.match(text(), /20 天最多完整倒手 19 次/);
});

test('MarketRulesLab: dropPct === stopLossPct has zero contradiction in slip narration', () => {
  mount('labs/MarketRulesLab');
  setSlider('价格冲击幅度', 5);
  setSlider('自动止损线', 5);
  assert.match(text(), /当日最大跌幅恰好触及 -5% 止损线/);
  assert.doesNotMatch(text(), /加上约 0\.2% 瞬时滑点，实际亏 -5\.0%/);
});

test('MarketRulesLab: A-share 2-day limit-down caps loss at -19% (1 - 0.9*0.9), not -20%', () => {
  mount('labs/MarketRulesLab');
  setSlider('价格冲击幅度', 25);
  assert.match(text(), /-19\.0%/);
  assert.doesNotMatch(text(), /最多累计按 -20% 演示/);
});

test('OptionsGreeksLab: renders convexity SVG and has no double minus sign', () => {
  mount('labs/OptionsGreeksLab');
  assert.ok(document.querySelectorAll('svg').length >= 1);
  assert.doesNotMatch(text(), /卖出 -/);
});

test('OptionsGreeksLab: DTE slider cannot exceed initial horizon t0 = 14', () => {
  mount('labs/OptionsGreeksLab');
  const dteSlider = slider('剩余到期天数');
  assert.equal(dteSlider.max, '14');
});

test('PerpetualFundingLab: lesson examples and boundary values', () => {
  mount('labs/PerpetualFundingLab');
  setSlider('资金费率', 3);
  setSlider('持仓天数', 10);
  assert.match(text(), /54814/);
});

test('PerpetualFundingLab: negative funding yields income, Short mode flips direction', () => {
  mount('labs/PerpetualFundingLab');
  setSlider('资金费率', -5);
  assert.match(text(), /累计资金费收入/);
  click('做空 Short');
  assert.match(text(), /累计资金费支出/);
  setSlider('当前标记价格', 56000);
  assert.match(text(), /\+\$6667/);
});

test('RateGravityLab: under 5.5% hike, dividend stocks lose less than 10Y Treasury (aligning with 00C)', () => {
  mount('labs/RateGravityLab');
  click('暴力加息抗通胀');
  const chgs = [...text().matchAll(/估值变动 ([+-]?\d+\.\d+)%/g)].map((m) => Number(m[1]));
  assert.equal(chgs.length, 4);
  assert.ok(
    chgs[2] > chgs[1] && chgs[1] > chgs[3],
    `Expected dividend(${chgs[2]}) > bond(${chgs[1]}) > growth(${chgs[3]})`,
  );
});

test('RateGravityLab lower rate shows a positive magnitude', () => {
  mount('labs/RateGravityLab');
  click('大放水低利率（1.0%）');
  assert.match(text(), /降息 2\.00%/);
  assert.doesNotMatch(text(), /降息 -/);
});

test('TradingBasicsLab: lesson examples and boundary values', () => {
  mount('labs/TradingBasicsLab');
  assert.match(text(), /1 bps = ¥5\.00/);
  assert.match(text(), /-¥100/);
  assert.match(text(), /¥-4100/);
  assert.match(text(), /¥5900/);
  assert.match(text(), /反向波动 18\.8% 触发强平/);
  setSlider('杠杆倍数', 10);
  setSlider('市场实际涨跌幅-', -25);
  assert.match(text(), /触及模拟强平线/);
  assert.match(text(), /反向波动 9\.3% 触发强平/);
  assert.ok(progress.loadProgress().completedLabs.includes('00b-trading-basics'));
});

test('VolatilityDragLab: no double-negative "净亏 -xx%"', () => {
  mount('labs/VolatilityDragLab');
  assert.doesNotMatch(text(), /净亏 -/);
});

test('VolatilityDragLab: monthly futures convergence divides by the entry price, including backwardation', () => {
  mount('labs/VolatilityDragLab');
  click('实验二');
  for (const premium of [1.8, 0, -1.5]) {
    setSlider('远月相对现货溢价', premium);
    assert.ok(text().includes(`年底净值：${(100 / (1 + premium / 100) ** 12).toFixed(1)}`));
  }
});
