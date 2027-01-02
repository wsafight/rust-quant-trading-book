import assert from 'node:assert/strict';
import { test } from 'node:test';
import { click, document, load, mount, progress, setSlider, slider, text } from './ui-harness.mjs';

test('AlphaDecayMonitorLab: lesson examples and boundary values', () => {
  mount('labs/AlphaDecayMonitorLab');
  assert.match(text(), /99\.0 vs 警报下沿 92\.2/);
  click('情景 3');
  assert.match(text(), /橙灯：假设市场环境切换/);
  click('情景 1');
  setSlider('滑点磨损', 16);
  assert.match(text(), /84\.6 vs 警报下沿 92\.2/);
  assert.match(text(), /暂停新增风险/);
  assert.doesNotMatch(text(), /继续按原计划/);
});

test('AlphaDecayMonitorLab: Scenario 2 with 0 bps extra slippage does not hard-claim 3x slippage', () => {
  mount('labs/AlphaDecayMonitorLab');
  click('情景 2');
  setSlider('滑点磨损', 0);
  assert.doesNotMatch(text(), /滑点超标 3 倍/);
});

test('AlphaDecayMonitorLab: Scenario 2 at 0 bps extra slippage matches Scenario 1 at 0 bps', () => {
  mount('labs/AlphaDecayMonitorLab');
  setSlider('滑点磨损', 0);
  const eq1 = text().match(/(\d+\.\d+) vs 警报下沿/)?.[1];
  click('情景 2');
  setSlider('滑点磨损', 0);
  const eq2 = text().match(/(\d+\.\d+) vs 警报下沿/)?.[1];
  assert.equal(eq2, eq1, `Scenario 2 at 0 bps (${eq2}) should match Scenario 1 at 0 bps (${eq1})`);
});

test('AlphaDecayMonitorLab: Scenario 2 defaults to 14 bps slippage and renders theoretical curve', () => {
  mount('labs/AlphaDecayMonitorLab');
  click('情景 2');
  const slipSlider = slider('滑点磨损');
  assert.equal(slipSlider.value, '14');
  assert.match(text(), /零额外滑点理论/);
});

test('AlphaDecayMonitorLab: Scenario 2 keeps yellow execution-drift verdict even when live breaches lower band', () => {
  mount('labs/AlphaDecayMonitorLab');
  click('情景 2');
  assert.match(text(), /黄灯：假设执行成本增加/);
  assert.match(text(), /理论账本/);
});

test('AlphaDecayMonitorLab shows yellow execution-drift verdict when Scenario 1 breaches via extra slippage', () => {
  mount('labs/AlphaDecayMonitorLab');
  setSlider('滑点磨损', 16);
  assert.match(text(), /理论账本/);
  assert.match(text(), /暂停新增风险/);
});

test('AlphaDecayMonitorLab scenario 2 at 0 bps shows the neutral zero-slippage verdict', () => {
  mount('labs/AlphaDecayMonitorLab');
  click('情景 2');
  setSlider('滑点磨损', 0);
  assert.match(text(), /绿灯：当前额外滑点 0 bps/);
  assert.doesNotMatch(text(), /假设执行成本增加/);
});

test('AlphaDecayMonitorLab scenario 1 at default 0 bps matches theoretical NAV 99.0', () => {
  mount('labs/AlphaDecayMonitorLab');
  assert.match(text(), /零额外滑点理论（99\.0）/);
  assert.match(text(), /模拟实盘（99\.0）/);
  assert.match(text(), /\+0 bps/);
});

test('BehavioralBiasLab: lesson examples and boundary values', () => {
  mount('labs/BehavioralBiasLab');
  setSlider('怕利润飞走', 0);
  setSlider('不甘心割肉', 0);
  click('开启：连亏递增补仓');
  assert.match(text(), /最终净值 126\.5/);
});

test('FactorCrowdingLab: 0% crowding yields zero crowding-driven quake shock', () => {
  mount('labs/FactorCrowdingLab');
  setSlider('市场跟风资金拥挤度', 0);
  click('模拟突发量化踩踏');
  assert.match(text(), /0\.0%/);
});

test('GridInventoryLab: lesson examples and boundary values', () => {
  mount('labs/GridInventoryLab');
  assert.match(text(), /库存 3 份.*288 元.*-18 元.*-16 元/);
  setSlider('终价', 60);
  setSlider('最多持有', 10);
  assert.match(text(), /库存 10 份.*890 元.*-290 元.*-288 元/);
});

test('KellyDrawdownLab: lesson examples and boundary values', () => {
  mount('labs/KellyDrawdownLab');
  assert.match(text(), /-62\.0%/);
  click('半凯利');
  assert.match(text(), /-36\.2%/);
});

test('MinimumVarianceLab: lesson examples and boundary values', () => {
  mount('labs/MinimumVarianceLab');
  assert.match(text(), /80\.00%.*80\.00%.*8\.94%.*66\.67%.*9\.43%/);
  setSlider('相关系数', -0.5);
  assert.match(text(), /A 无约束 71\.43%/);
});

test('MomentumRankingLab: lesson examples and boundary values', () => {
  mount('labs/MomentumRankingLab');
  assert.match(text(), /A\/B\/C：-4%、-8%、-12%.*横截面第一：A/);
  assert.match(text(), /时间序列正动量：无，持现金/);
  setSlider('整体市场平移', 10);
  assert.match(text(), /A\/B\/C：6%、2%、-2%/);
  assert.match(text(), /时间序列正动量：A、B/);
});

test('OverfittingLab: plateau mode synchronizes left KPI with 5x5 center cell & zero trueEdge never paints fake green', () => {
  mount('labs/OverfittingLab');
  click('参数高原');
  setSlider('策略真实 Alpha', 0);
  const cells = [...document.querySelectorAll('.grid.grid-cols-5 > div')];
  assert.equal(cells.length, 25);
  assert.ok(cells.every((c) => !c.className.includes('bg-emerald-500')));
});

test('OverfittingLab: trueEdge=0 yields 0.00 OOS Sharpe (never negative drift)', () => {
  mount('labs/OverfittingLab');
  setSlider('策略真实 Alpha', 0);
  setSlider('网格调参尝试次数', 100);
  assert.match(text(), /样本外示意 Sharpe0\.00/);
});

test('OverfittingLab: zero-alpha plateau does not claim "全部稳定盈利"', () => {
  mount('labs/OverfittingLab');
  click('参数高原');
  setSlider('策略真实 Alpha', 0);
  assert.doesNotMatch(text(), /全部稳定盈利/);
});

test('PairsArbLab: lesson examples and boundary values', () => {
  mount('labs/PairsArbLab');
  click('注入协整结构破裂');
  assert.match(text(), /-\$259/);
});

test('PairsArbLab: renders both spread/z-score SVG and cumulative PnL SVG', () => {
  mount('labs/PairsArbLab');
  assert.ok(document.querySelectorAll('svg').length >= 2);
});

test('PairsArbLab: enforces exitZ < entryZ invariant', () => {
  mount('labs/PairsArbLab');
  setSlider('平仓阈值', 1.4);
  setSlider('开仓阈值', 1.2);
  const exitSlider = slider('平仓阈值');
  assert.ok(Number(exitSlider.value) < 1.2, `Expected exitZ (${exitSlider.value}) < entryZ (1.2)`);
});

test('PortfolioRiskParityLab: lesson examples and boundary values', () => {
  mount('labs/PortfolioRiskParityLab');
  assert.match(text(), /77\.1%/);
  setSlider('高波趋势策略 C 年化波动率', 36);
  setSlider('常态策略间相关系数', 0);
  assert.match(text(), /86\.2%/);
});

test('PortfolioRiskParityLab: asymmetric correlation toggle exposes IVW != true ERC', () => {
  mount('labs/PortfolioRiskParityLab');
  click('检验 IVW ≠ 真 ERC');
  assert.match(text(), /非对称相关/);
});

test('PortfolioRiskParityLab locks correlation slider in asymmetric mode', () => {
  mount('labs/PortfolioRiskParityLab');
  const corrSlider = () => slider('常态策略间相关系数');
  assert.equal(corrSlider().disabled, false);
  click('检验 IVW ≠ 真 ERC');
  assert.equal(corrSlider().disabled, true);
  assert.match(text(), /已锁定（A\/B 0\.85, C 0）/);
});

test('RankIcLab: lesson examples and boundary values', () => {
  mount('labs/RankIcLab');
  assert.match(text(), /收益排名 5、2、3、4、1.*平方差和 32.*Rank IC -0\.60/);
  setSlider('对调的第一名次', 2);
  setSlider('对调的第二名次', 4);
  assert.match(text(), /平方差和 8.*Rank IC 0\.60/);
});

test('StrategyLandscapeLab: lesson examples and boundary values', () => {
  mount('labs/StrategyLandscapeLab');
  assert.match(text(), /流派档案：CTA 趋势跟踪/);
  assert.match(text(), /当前身份：推荐/);
  click('网格震荡交易');
  assert.match(text(), /流派档案：网格震荡交易/);
  assert.match(text(), /当前身份：谨慎尝试/);
  click('头部机构');
  assert.match(text(), /流派档案：网格震荡交易/);
  assert.ok(progress.loadProgress().completedLabs.includes('21-strategy-landscape'));
});

test('TrendVsReversionLab: lesson examples and boundary values', () => {
  mount('labs/TrendVsReversionLab');
  assert.match(text(), /笔数胜率 7%/);
  assert.match(text(), /笔数胜率 93%/);
  click('长期宽幅震荡市');
  assert.match(text(), /净值 124\.2/);
  assert.match(text(), /笔数胜率 96%/);
});

test('TrendVsReversionLab separates bidirectional mean reversion from spot grid', () => {
  mount('labs/TrendVsReversionLab');
  assert.match(text(), /双向均值回归/);
  assert.doesNotMatch(text(), /均值回归 \/ 网格/);
});

test('Overfitting expected max normal is exact at N=2 and calibrated at N=3/100', () => {
  const { expectedMaxNormal } = load('src/components/labs/OverfittingLab');
  assert.ok(Math.abs(expectedMaxNormal(2) - 1 / Math.sqrt(Math.PI)) < 1e-12);
  assert.ok(Math.abs(expectedMaxNormal(3) - 0.8463) < 0.02);
  assert.ok(Math.abs(expectedMaxNormal(100) - 2.5076) < 0.05);
  assert.ok(expectedMaxNormal(500) > expectedMaxNormal(100));
});
