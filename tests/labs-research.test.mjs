import assert from 'node:assert/strict';
import { test } from 'node:test';
import { click, document, mount, progress, setSlider, text } from './ui-harness.mjs';

test('CompoundReturnsLab: restore clears changed flags', () => {
  mount('labs/CompoundReturnsLab');
  setSlider('首日收益', 20);
  setSlider('次日收益', 30);
  assert.match(text(), /已比较全部变量/);
  click('恢复参数');
  assert.match(text(), /0\/2/);
  assert.doesNotMatch(text(), /已比较全部变量/);
});

test('CompoundReturnsLab -50% / +100% preset recovers exactly to 100.000', () => {
  mount('labs/CompoundReturnsLab');
  click('−50% / +100%');
  assert.match(text(), /期末 100\.000 元/);
  assert.match(text(), /累计收益 0\.000%/);
});

test('CostReplayLab: displays cash, position, and equity SVG', () => {
  mount('labs/CostReplayLab');
  assert.match(text(), /现金 892\.893/);
  assert.match(text(), /持仓 1 手/);
  assert.ok(document.querySelectorAll('svg').length >= 1);
});

test('ExpectancyLab: lesson examples and boundary values', () => {
  mount('labs/ExpectancyLab');
  assert.match(text(), /单笔净期望 -0\.400 元.*十笔期望 -4\.00 元/);
  assert.match(text(), /盈亏平衡胜率 93\.08%/);
  setSlider('胜率', 50);
  assert.match(text(), /单笔净期望 -5\.600 元/);
});

test('FreezeRuleLab: input audit and completion guard', () => {
  mount('labs/FreezeRuleLab');
  click('查看不冻结的 3 类漏洞');
  assert.match(text(), /漏洞警示/);
  assert.deepEqual(progress.loadProgress().completedLabs, []);
});

test('MeanIntervalLab: lesson examples and boundary values', () => {
  mount('labs/MeanIntervalLab');
  assert.match(text(), /均值区间 \[-0\.19, 0\.79\] 个百分点.*包含零/);
  assert.match(text(), /t 统计量 1\.20.*年化信息比率 IR 0\.69/);
  setSlider('月数', 240);
  assert.match(text(), /均值区间 \[0\.11, 0\.49\] 个百分点.*不包含零/);
  assert.match(text(), /t 统计量 3\.10/);
});

test('MovingAverageLab: restore clears changed flags', () => {
  mount('labs/MovingAverageLab');
  setSlider('第五日收盘', 100);
  setSlider('现有持仓', 1);
  assert.match(text(), /已比较全部变量/);
  click('恢复参数');
  assert.match(text(), /0\/2/);
  assert.doesNotMatch(text(), /已比较全部变量/);
});

test('PaperMonitorLab: default 35 bps triggers earlier (day 17) than 10 bps baseline (day 22)', () => {
  mount('labs/PaperMonitorLab');
  assert.match(text(), /第 22 日触线/);
  assert.match(text(), /第 17 日首次触线/);
});

test('PerformanceRatiosLab: default +2%/-12% does not recover within year (needs ~7 months) and renders SVG', () => {
  mount('labs/PerformanceRatiosLab');
  assert.match(text(), /年内未回本（需约 7 个月）/);
  assert.ok(document.querySelectorAll('svg').length >= 1);
  setSlider('第六月跌幅', 0);
  assert.match(text(), /无回撤/);
  assert.match(text(), /下行偏差与最大回撤为 0/);
});

test('PerformanceRatiosLab: a higher risk-free rate reduces Sharpe and Sortino', () => {
  mount('labs/PerformanceRatiosLab');
  const getSharpe = () => Number(text().match(/夏普\s+([-\d.]+)/)[1]);
  const getSortino = () => Number(text().match(/Sortino\s+([-\d.]+)/)[1]);
  const sharpe0 = getSharpe();
  const sortino0 = getSortino();
  setSlider('年化无风险利率', 6);
  assert.ok(getSharpe() < sharpe0, 'higher risk-free rate must reduce Sharpe');
  assert.ok(getSortino() < sortino0, 'higher risk-free rate must reduce Sortino');
  assert.match(text(), /无风险利率/);
});

test('PriceAuditLab: input audit and completion guard', () => {
  mount('labs/PriceAuditLab');
  click('前导零');
  assert.match(text(), /拒绝/);
  click('尾部截断');
  assert.match(text(), /23 行/);
});

test('StudyReportLab uses peak-day deployment (D7 = 110) and max peak-to-trough drawdown', () => {
  mount('labs/StudyReportLab');
  assert.match(text(), /峰值日持仓市值 110 元的比例为 24\.1%/);
  assert.doesNotMatch(text(), /23\.9%/);
});

test('SurvivorshipBiasLab: lesson examples and boundary values', () => {
  mount('labs/SurvivorshipBiasLab');
  assert.match(text(), /10 年终值 102\.7.*年化 \+0\.3%/);
  assert.match(text(), /已清除全部数据污染（还原真相）/);
  click('① 幸存者偏差');
  assert.match(text(), /掺入 1 项数据污染后的“朋友圈战绩”/);
  assert.match(text(), /10 年终值 203\.3.*年化 \+7\.4%/);
  assert.match(text(), /本情景的年化差值为 \+7\.1 个百分点/);
  assert.ok(progress.loadProgress().completedLabs.includes('08b-survivorship-bias'));
});

test('TurnoverLab: lesson examples and boundary values', () => {
  mount('labs/TurnoverLab');
  assert.match(text(), /10 万元账户成本 40\.00 元.*净收益 4\.00 bps/);
  assert.match(text(), /盈亏平衡单边成本：20\.00 bps/);
  setSlider('绝对换手', 100);
  assert.match(text(), /10 万元账户成本 100\.00 元.*净收益 -2\.00 bps/);
  assert.match(text(), /盈亏平衡单边成本：8\.00 bps/);
});

test('ValidationLab: lesson examples and boundary values', () => {
  mount('labs/ValidationLab');
  assert.match(text(), /2\/5.*994\.791.*2\/5.*994\.791/);
  assert.match(text(), /第 13–24 日保留验证段（已锁定）/);
  click('按登记的 2/5 规则揭晓验证结果');
  assert.match(text(), /基准末值 976\.383.*验证收益 -1\.85%.*现金基准 0%/);
  assert.ok(progress.loadProgress().completedLabs.includes('project-25'));
});

test('WalkForwardLab: lesson examples and boundary values', () => {
  mount('labs/WalkForwardLab');
  assert.match(text(), /1–11.*12–14.*15–19/);
  assert.match(text(), /最后一条训练标签截止第 14 日/);
  setSlider('标签跨度 h', 1);
  assert.match(text(), /训练决策日 1–13.*排除第 14 日/);
});
