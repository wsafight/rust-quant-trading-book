import { generate } from '../scripts/generate-content.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test, after, beforeEach } from 'node:test';
import { JSDOM } from 'jsdom';
import ts from 'typescript';

generate();
const dom = new JSDOM('<div id="root"></div>', { url: 'https://example.test/' });
const { window } = dom;
const { document, CustomEvent } = window;
Object.assign(globalThis, {
  window,
  document,
  CustomEvent,
  HTMLElement: window.HTMLElement,
  Node: window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
window.HTMLElement.prototype.scrollIntoView = () => {};
const require = createRequire(import.meta.url);
const { act, createElement } = require('react');
const root = require('react-dom/client').createRoot(document.querySelector('#root'));
const cache = new Map();

// Follow the project's TypeScript test convention, with TSX and Vite's ?raw fixtures.
function load(file) {
  if (file.endsWith('.json')) return JSON.parse(fs.readFileSync(file, 'utf8'));
  if (file.endsWith('?raw')) return { default: fs.readFileSync(file.slice(0, -4), 'utf8'), __esModule: true };
  if (!path.extname(file)) file += fs.existsSync(`${file}.ts`) ? '.ts' : '.tsx';
  if (cache.has(file)) return cache.get(file);
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  const exports = {};
  cache.set(file, exports);
  const localRequire = id => id.startsWith('.') ? load(path.join(path.dirname(file), id)) : require(id);
  new Function('require', 'exports', outputText)(localRequire, exports);
  return exports;
}

const progress = load('src/lib/progress.ts');
const text = () => document.body.textContent;
const mount = (name, props = {}) => act(() => {
  root.render(createElement(load(`src/components/${name}.tsx`).default, props));
});
const freshMount = (name, props = {}) => {
  act(() => root.render(null));
  mount(name, props);
};
const click = (label, parent = document) => {
  const button = [...parent.querySelectorAll('button')].find(b => b.textContent.includes(label));
  assert.ok(button, `Missing ${label}`);
  act(() => button.click());
};
function setInput(index, value, type = 'input') {
  const input = document.querySelectorAll(type)[index];
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set;
    setter.call(input, String(value));
    input.dispatchEvent(new window.Event(type === 'select' ? 'change' : 'input', { bubbles: true }));
  });
}
beforeEach(() => {
  act(() => root.render(null));
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});
after(() => { act(() => root.unmount()); window.close(); });

test('labs never auto-complete and remain finite at slider boundaries', () => {
  for (const file of fs.readdirSync('src/components/labs').filter(f => f.endsWith('.tsx'))) {
    window.localStorage.clear();
    mount(`labs/${file.slice(0, -4)}`);
    assert.deepEqual(progress.loadProgress().completedLabs, [], file);
    document.querySelectorAll('input').forEach((input, i) => {
      if (input.type !== 'range') return;
      for (const v of [input.min, input.max]) {
        setInput(i, v);
        assert.doesNotMatch(document.body.innerHTML, /\b(NaN|Infinity)\b/, file);
      }
    });
  }
});

test('order-book walkthrough uses executed quantity and requires all tasks', () => {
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

test('ledger walkthrough conserves equity under replay and repricing', () => {
  mount('labs/LedgerReconcileLab');
  click('买 10 @ 100'); click('买 10 @ 102'); click('卖 15'); click('重放');
  assert.match(text(), /100033\.00 == Init \+ Realized \+ Unrealized − Fees = 100033\.00/);
  click('切换 Mark');
  assert.match(text(), /100063\.00/);
});

test('example values and breach guidance match lesson instructions', () => {
  mount('labs/KellyDrawdownLab');
  assert.match(text(), /-62\.0%/); click('半凯利'); assert.match(text(), /-36\.2%/);
  mount('labs/PortfolioRiskParityLab');
  assert.match(text(), /77\.1%/); setInput(1, 36); setInput(0, 0); assert.match(text(), /86\.2%/);
  mount('labs/PerpetualFundingLab');
  setInput(2, 3); setInput(3, 10); assert.match(text(), /54814/);
  mount('labs/AlphaDecayMonitorLab');
  assert.match(text(), /99\.0 vs 警报下沿 92\.2/);
  click('情景 3'); assert.match(text(), /橙灯：假设市场环境切换/);
  click('情景 1'); setInput(0, 16); assert.match(text(), /84\.6 vs 警报下沿 92\.2/);
  assert.match(text(), /暂停新增风险/); assert.doesNotMatch(text(), /继续按原计划/);
  // Regression guards for lab math & state-machine fixes
  mount('labs/TrendVsReversionLab');
  assert.match(text(), /笔数胜率 7%/); assert.match(text(), /笔数胜率 93%/);
  click('长期宽幅震荡市');
  assert.match(text(), /净值 124\.2/); assert.match(text(), /笔数胜率 96%/);
  mount('labs/PairsArbLab');
  click('注入协整结构破裂');
  assert.match(text(), /-\$259/);
  mount('labs/BehavioralBiasLab');
  setInput(0, 0); setInput(1, 0); click('开启：连亏递增补仓');
  assert.match(text(), /最终净值 126\.5/);
  mount('labs/OmsStateMachineLab');
  click('+ NewAck'); click('+ CancelReq'); click('+ Timeout'); click('+ NewAck');
  assert.match(text(), /撤单超时 Uncertain：迟到\/重传的 NewAck 不能解除风险锁/);
  mount('labs/WorstCaseRiskLab');
  click('Kill Switch: 正常'); click('切换买卖'); setInput(4, 2);
  assert.match(text(), /AllowReduceOnly/);
  mount('labs/BackpressureLatencyLab');
  click('有界阻塞'); assert.match(text(), /反压阻塞上游读线程/);
  click('丢旧保新'); assert.match(text(), /物理下界/);
});

test('previously untested labs match lesson reference values and completion ids', () => {
  mount('labs/ExpectancyLab');
  assert.match(text(), /单笔净期望 -0\.400 元 · 十笔期望 -4\.00 元/);
  assert.match(text(), /盈亏平衡胜率 93\.08%/);
  setInput(0, 50);
  assert.match(text(), /单笔净期望 -5\.600 元/);

  mount('labs/MeanIntervalLab');
  assert.match(text(), /均值区间 \[-0\.19, 0\.79\] 个百分点 · 包含零/);
  assert.match(text(), /t 统计量 1\.20 · 年化信息比率 IR 0\.69/);
  setInput(2, 240);
  assert.match(text(), /均值区间 \[0\.11, 0\.49\] 个百分点 · 不包含零/);
  assert.match(text(), /t 统计量 3\.10/);

  mount('labs/MomentumRankingLab');
  assert.match(text(), /A\/B\/C：-4%、-8%、-12% · 横截面第一：A/);
  assert.match(text(), /时间序列正动量：无，持现金/);
  setInput(0, 10);
  assert.match(text(), /A\/B\/C：6%、2%、-2%/);
  assert.match(text(), /时间序列正动量：A、B/);

  mount('labs/RankIcLab');
  assert.match(text(), /收益排名 5、2、3、4、1 · 平方差和 32 · Rank IC -0\.60/);
  setInput(0, 2); setInput(1, 4);
  assert.match(text(), /平方差和 8 · Rank IC 0\.60/);

  mount('labs/TurnoverLab');
  assert.match(text(), /10 万元账户成本 40\.00 元 · 净收益 4\.00 bps/);
  assert.match(text(), /盈亏平衡单边成本：20\.00 bps/);
  setInput(1, 100);
  assert.match(text(), /10 万元账户成本 100\.00 元 · 净收益 -2\.00 bps/);
  assert.match(text(), /盈亏平衡单边成本：8\.00 bps/);

  mount('labs/GridInventoryLab');
  assert.match(text(), /当前库存 3 份（成本 288 元） · 浮动盈亏 -18 元 · 账户合计 -16 元/);
  setInput(0, 60); setInput(1, 10);
  assert.match(text(), /当前库存 10 份（成本 890 元） · 浮动盈亏 -290 元 · 账户合计 -288 元/);

  mount('labs/WalkForwardLab');
  assert.match(text(), /训练决策日 1–11 · 排除 12–14（清除重叠标签 Purging） · 验证 15–19/);
  assert.match(text(), /最后一条训练标签截止第 14 日/);
  setInput(1, 1);
  assert.match(text(), /训练决策日 1–13 · 排除第 14 日/);

  mount('labs/MinimumVarianceLab');
  assert.match(text(), /A 无约束 80\.00% · 只做多 80\.00%（组合波动 8\.94%） · 逆波动率 66\.67%（组合波动 9\.43%）/);
  setInput(1, -0.5);
  assert.match(text(), /A 无约束 71\.43%/);

  mount('labs/MarketBasicsLab');
  assert.match(text(), /平均每斤花了 100\.24 元/);
  setInput(0, 60);
  assert.match(text(), /平均每斤花了 100\.45 元，比最便宜摊位贵了 \+0\.35 元\/斤/);
  click('限价单（封顶出价）');
  assert.match(text(), /你挂了「最多出 100\.0 元」的限价单/);
  assert.ok(progress.loadProgress().completedLabs.includes('00a-market-basics'));

  mount('labs/TradingBasicsLab');
  assert.match(text(), /1 bps = ¥5\.00/);
  assert.match(text(), /-¥100/);
  assert.match(text(), /¥-4100/);
  assert.match(text(), /¥5900/);
  assert.match(text(), /反向波动 18\.8% 触发强平/);
  setInput(1, 10); setInput(2, -25);
  assert.match(text(), /触及模拟强平线/);
  assert.match(text(), /反向波动 9\.3% 触发强平/);
  assert.ok(progress.loadProgress().completedLabs.includes('00b-trading-basics'));

  mount('labs/ValidationLab');
  assert.match(text(), /候选 \(2\/5\) 开发段末值 994\.791 · 事前登记 2\/5 基准开发末值 994\.791/);
  assert.match(text(), /第 13–24 日验证段（已锁定）/);
  click('按登记的 2/5 规则揭晓验证结果');
  assert.match(text(), /基准末值 976\.383 · 验证收益 -1\.85% · 现金基准 0%/);
  assert.ok(progress.loadProgress().completedLabs.includes('project-25'));

  mount('labs/SurvivorshipBiasLab');
  assert.match(text(), /10 年终值 102\.7 · 年化 \+0\.3%/);
  assert.match(text(), /已清除全部数据污染（还原真相）/);
  click('① 幸存者偏差');
  assert.match(text(), /掺入 1 项数据污染后的“朋友圈战绩”/);
  assert.match(text(), /10 年终值 203\.3 · 年化 \+7\.4%/);
  assert.match(text(), /本情景的年化差值为 \+7\.1 个百分点/);
  assert.ok(progress.loadProgress().completedLabs.includes('08b-survivorship-bias'));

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

test('regression guards for audit fixes across labs', () => {
  // 1) WorstCaseRiskLab: stale market data must always block, even when Kill Switch is armed and order is reduce-only
  mount('labs/WorstCaseRiskLab');
  click('行情: 新鲜');
  click('Kill Switch: 正常');
  click('切换买卖');
  setInput(4, 2);
  assert.match(text(), /StaleMarketData/);
  assert.doesNotMatch(text(), /AllowReduceOnly/);

  // 2) OmsStateMachineLab: cancel-timeout Uncertain keeps lock on PartialFill, rejects Reject, and Open absorbs duplicate NewAck
  mount('labs/OmsStateMachineLab');
  click('+ NewAck');
  click('+ NewAck');
  assert.match(text(), /幂等吸收迟到\/重传的 NewAck，绝不回退 Open/);
  click('重置订单');
  click('+ NewAck');
  click('+ CancelReq');
  click('+ Timeout');
  click('+ PartialFill');
  assert.match(text(), /继续保持 Uncertain 锁/);
  click('+ Reject');
  assert.match(text(), /撤单超时 Uncertain 不可接受下单 Reject 释放敞口/);

  // 3) MarketRulesLab: A-share T+1 caps 20 days at 19 round trips and does not claim stop-loss breach when drop < stop
  mount('labs/MarketRulesLab');
  setInput(0, 4);
  setInput(1, 9);
  assert.match(text(), /尚未触及 -9% 止损线/);
  assert.doesNotMatch(text(), /跌破 -9% 止损线/);
  click('情景 B');
  assert.match(text(), /20 天最多完整倒手 19 次/);

  // 4) ExecutionSplitLab: exact integer conservation & highlighted winner badge
  mount('labs/ExecutionSplitLab');
  setInput(0, 200);
  setInput(1, 7);
  assert.match(text(), /最低 IS/);
  const sliceQtyNodes = [...document.querySelectorAll('span.font-mono')].filter((el) =>
    /^\d+$/.test(el.textContent?.trim() ?? ''),
  );
  const vwapSum = sliceQtyNodes.slice(-7).reduce((acc, el) => acc + Number(el.textContent), 0);
  assert.equal(vwapSum, 200);

  // 5) OverfittingLab: plateau mode synchronizes left KPI with 5x5 center cell & zero trueEdge never paints fake green
  mount('labs/OverfittingLab');
  click('参数高原');
  setInput(1, 0);
  const cells = [...document.querySelectorAll('.grid.grid-cols-5 > div')];
  assert.equal(cells.length, 25);
  assert.ok(cells.every((c) => !c.className.includes('bg-emerald-500')));

  // 6) BackpressureLatencyLab: sub-critical 96% load shows positive queue backlog under unbounded FIFO
  mount('labs/BackpressureLatencyLab');
  setInput(1, 2500);
  setInput(0, 2250);
  assert.doesNotMatch(text(), /队列积压量0 条/);

  // 7) OptionsGreeksLab: renders convexity SVG and has no double minus sign
  mount('labs/OptionsGreeksLab');
  assert.ok(document.querySelectorAll('svg').length >= 1);
  assert.doesNotMatch(text(), /卖出 -/);

  // 8) PairsArbLab: renders both spread/z-score SVG and cumulative PnL SVG
  mount('labs/PairsArbLab');
  assert.ok(document.querySelectorAll('svg').length >= 2);

  // 9) Missing sliders restored in 18F / 19B / 19C labs
  for (const lab of ['labs/ClassifierThresholdLab', 'labs/RebalanceLab', 'labs/TailStressLab']) {
    mount(lab);
    const ranges = [...document.querySelectorAll('input[type="range"]')];
    assert.ok(ranges.length >= 3, `${lab} should have at least 3 range sliders`);
  }
});

test('regression guards for second-pass audit and lab upgrades', () => {
  // 1) AdverseSelectionLab: fill probability obeys price-time priority (never increases toward queue tail)
  mount('labs/AdverseSelectionLab');
  setInput(1, 90);
  setInput(2, 250);
  setInput(0, 0);
  const readFillPct = () => Number(text().match(/挂单成交率(\d+\.\d+)%/)?.[1]);
  const readToxicShare = () => Number(text().match(/成交中“有毒”占比(\d+\.\d+)%/)?.[1]);
  const fillFront = readFillPct();
  const toxicFront = readToxicShare();
  setInput(0, 100);
  const fillBack = readFillPct();
  const toxicBack = readToxicShare();
  assert.ok(fillBack <= fillFront, `Expected fillBack (${fillBack}) <= fillFront (${fillFront})`);
  assert.ok(toxicBack > toxicFront, `Expected toxicBack (${toxicBack}) > toxicFront (${toxicFront})`);

  // 2) ExecutionSplitLab: volume mismatch toggle lets TWAP beat VWAP
  mount('labs/ExecutionSplitLab');
  assert.match(text(), /当前最低执行落差（IS）：VWAP 跟量拆单/);
  click('模拟量曲线预测失准');
  assert.match(text(), /当前最低执行落差（IS）：TWAP 均匀拆单/);

  // 3) AssetClassesLab: rate-hike scenario exhibits negative bond return
  mount('labs/AssetClassesLab');
  click('加息双杀');
  assert.match(text(), /-8\.5%/);

  // 4) PerpetualFundingLab: negative funding yields income, Short mode flips direction
  mount('labs/PerpetualFundingLab');
  setInput(2, -5);
  assert.match(text(), /累计资金费收入/);
  click('做空 Short');
  assert.match(text(), /累计资金费支出/);
  setInput(1, 56000);
  assert.match(text(), /\+\$6667/);

  // 5) OptionsGreeksLab: DTE slider cannot exceed initial horizon t0 = 14
  mount('labs/OptionsGreeksLab');
  const dteSlider = document.querySelectorAll('input[type="range"]')[2];
  assert.equal(dteSlider.max, '14');

  // 6) AlphaDecayMonitorLab: Scenario 2 with 0 bps extra slippage does not hard-claim 3x slippage
  mount('labs/AlphaDecayMonitorLab');
  click('情景 2');
  setInput(0, 0);
  assert.doesNotMatch(text(), /滑点超标 3 倍/);

  // 7) BackpressureLatencyLab: burst slider step=50 reaches 2400
  mount('labs/BackpressureLatencyLab');
  const burstSlider = document.querySelectorAll('input[type="range"]')[0];
  assert.equal(burstSlider.step, '50');
  setInput(0, 2400);
  assert.match(text(), /2400 msg\/s/);

  // 8) CallSpreadLab: renders interactive SVG payoff chart and marks completion on slide
  window.localStorage.clear();
  mount('labs/CallSpreadLab');
  assert.ok(document.querySelectorAll('svg').length >= 1);
  assert.match(text(), /K₁=100/);
  setInput(0, 108);
  assert.match(text(), /\+5\.00/);
  assert.deepEqual(progress.loadProgress().completedLabs, ['20c-vertical-call-spread']);

  // 9) E2eFaultRecoveryLab: real stateful fault injection, Fail-Closed reject, and 3-step recovery
  window.localStorage.clear();
  mount('labs/E2eFaultRecoveryLab');
  click('注入断网与撤单超时');
  assert.match(text(), /模式：LOCKED/);
  click('发送探测单');
  assert.match(text(), /已拦截拒单/);
  click('申请解锁恢复');
  assert.match(text(), /拒绝解锁（Fail-Closed）/);
  assert.deepEqual(progress.loadProgress().completedLabs, []);
  click('① 查单补记终态');
  click('② 核对账户权益');
  click('③ 重建盘口快照');
  click('申请解锁恢复');
  assert.match(text(), /模式：LIVE/);
  click('发送探测单');
  assert.match(text(), /最小探测单顺利放行/);
  assert.deepEqual(progress.loadProgress().completedLabs, ['lab-e2e-fault-recovery']);

  // 10) FactorCrowdingLab: 0% crowding yields zero crowding-driven quake shock
  mount('labs/FactorCrowdingLab');
  setInput(0, 0);
  click('模拟突发量化踩踏');
  assert.match(text(), /0\.0%/);

  // 11) Monotonic curriculum order helper maps all 55 lessons strictly 01..55
  const { CURRICULUM, getLessonOrder, formatLessonOrder } = load('src/data/curriculum.ts');
  assert.equal(getLessonOrder(CURRICULUM[0].slug), 1);
  assert.equal(formatLessonOrder(CURRICULUM[0].slug), '01');
  assert.equal(getLessonOrder(CURRICULUM[CURRICULUM.length - 1].slug), CURRICULUM.length);
  assert.equal(formatLessonOrder(CURRICULUM[CURRICULUM.length - 1].slug), String(CURRICULUM.length).padStart(2, '0'));
});

test('regression guards for third-pass audit lab fixes', () => {
  // 1) PerformanceRatiosLab: default +2%/-12% does not recover within year (needs ~7 months) and renders SVG
  mount('labs/PerformanceRatiosLab');
  assert.match(text(), /年内未回本（需约 7 个月）/);
  assert.ok(document.querySelectorAll('svg').length >= 1);
  setInput(1, 0);
  assert.match(text(), /无回撤/);
  assert.match(text(), /下行偏差与最大回撤为 0/);

  // 2) CostReplayLab: displays cash, position, and equity SVG
  mount('labs/CostReplayLab');
  assert.match(text(), /现金 892\.893/);
  assert.match(text(), /持仓 1 手/);
  assert.ok(document.querySelectorAll('svg').length >= 1);

  // 3) LedgerReconcileLab: displays cumulative Fees KPI
  mount('labs/LedgerReconcileLab');
  assert.match(text(), /累计费用 Fees = 0\.00/);
  click('买 10 @ 100');
  assert.match(text(), /¥2\.0/);
  click('买 10 @ 102');
  assert.match(text(), /¥4\.0/);
  click('卖 15');
  assert.match(text(), /¥7\.0/);

  // 4) BackpressureLatencyLab: consistent end-to-end bounded-block P50, monotonic 96%-100%, drop-oldest conservation
  mount('labs/BackpressureLatencyLab');
  click('有界阻塞');
  assert.match(text(), /端到端 P50 约 \d{3,} ms/);
  click('丢旧保新');
  assert.match(text(), /保留最新 16 条、丢弃 4484 条陈旧帧（严格守恒）/);
  click('无界队列');
  setInput(1, 2500);
  setInput(0, 2400);
  const p99At2400 = Number(text().match(/P99 顶到 (\d+\.\d+) ms/)?.[1]);
  setInput(0, 2450);
  const p99At2450 = Number(text().match(/P99 顶到 (\d+\.\d+) ms/)?.[1]);
  setInput(0, 2500);
  const p99At2500 = Number(text().match(/P99 已冲至 (\d+\.\d+) ms/)?.[1]);
  assert.ok(p99At2400 < p99At2450 && p99At2450 < p99At2500, `Expected monotonic P99: ${p99At2400} < ${p99At2450} < ${p99At2500}`);

  // 5) OmsStateMachineLab: DupFill is disabled before any fill and enabled after a fill
  mount('labs/OmsStateMachineLab');
  const dupBtnBefore = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('DupFill'));
  assert.ok(dupBtnBefore?.disabled, 'DupFill should be disabled before any fill occurs');
  click('+ PartialFill');
  const dupBtnAfter = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('DupFill'));
  assert.equal(dupBtnAfter?.disabled, false);

  // 6) E2eFaultRecoveryLab: probing before fault injection must not unlock or complete the lab
  window.localStorage.clear();
  mount('labs/E2eFaultRecoveryLab');
  click('发送探测单');
  assert.match(text(), /系统尚未注入故障/);
  assert.deepEqual(progress.loadProgress().completedLabs, []);

  // 7) WorstCaseRiskLab: Kill Switch + stale book + risk-increasing buy returns TradingDisabled (matches code/src/risk.rs)
  mount('labs/WorstCaseRiskLab');
  click('行情: 新鲜');
  click('Kill Switch: 正常');
  assert.match(text(), /TradingDisabled/);
  assert.doesNotMatch(text(), /StaleMarketData/);

  // 8) MarketRulesLab: dropPct === stopLossPct has zero contradiction in slip narration
  mount('labs/MarketRulesLab');
  setInput(0, 5);
  setInput(1, 5);
  assert.match(text(), /当日最大跌幅恰好触及 -5% 止损线/);
  assert.doesNotMatch(text(), /加上约 0\.2% 瞬时滑点，实际亏 -5\.0%/);

  // 9) InventorySkewLab: default inventory +2 starts non-crossing and uses 元 (no $)
  mount('labs/InventorySkewLab');
  assert.doesNotMatch(text(), /穿价提示/);
  assert.doesNotMatch(text(), /\$/);
  setInput(0, 8);
  assert.match(text(), /穿价提示/);

  // 10) PairsArbLab: enforces exitZ < entryZ invariant
  mount('labs/PairsArbLab');
  setInput(1, 1.4);
  setInput(0, 1.2);
  const exitSlider = document.querySelectorAll('input[type="range"]')[1];
  assert.ok(Number(exitSlider.value) < 1.2, `Expected exitZ (${exitSlider.value}) < entryZ (1.2)`);

  // 11) AlphaDecayMonitorLab: Scenario 2 at 0 bps extra slippage matches Scenario 1 at 0 bps
  mount('labs/AlphaDecayMonitorLab');
  setInput(0, 0);
  const eq1 = text().match(/(\d+\.\d+) vs 警报下沿/)?.[1];
  click('情景 2');
  setInput(0, 0);
  const eq2 = text().match(/(\d+\.\d+) vs 警报下沿/)?.[1];
  assert.equal(eq2, eq1, `Scenario 2 at 0 bps (${eq2}) should match Scenario 1 at 0 bps (${eq1})`);
});

test('regression guards for fourth-pass full optimization fixes', () => {
  // 1) MarketRulesLab: A-share 2-day limit-down caps loss at -19% (1 - 0.9*0.9), not -20%
  mount('labs/MarketRulesLab');
  setInput(0, 25);
  assert.match(text(), /-19\.0%/);
  assert.doesNotMatch(text(), /最多累计按 -20% 演示/);

  // 2) BacktestModelsLab: Touch >= L2Queue >= TradeThrough monotonic ordering across queueAhead
  mount('labs/BacktestModelsLab');
  for (const queueAhead of [0, 14, 40]) {
    setInput(2, queueAhead);
    const nums = [...text().matchAll(/([+-]?\d+)% 区间/g)].map((m) => Number(m[1]));
    assert.equal(nums.length, 3);
    const [touch, l2, through] = nums;
    assert.ok(touch >= l2 && l2 >= through, `Expected Touch(${touch}) >= L2Queue(${l2}) >= TradeThrough(${through}) at queueAhead=${queueAhead}`);
  }

  // 3) OverfittingLab: trueEdge=0 yields 0.00 OOS Sharpe (never negative drift)
  mount('labs/OverfittingLab');
  setInput(1, 0);
  setInput(0, 100);
  assert.match(text(), /样本外示意 Sharpe0\.00/);

  // 4) ExecutionSplitLab: Almgren-Chriss U-shaped cost curve with interior optimum around 3-5 slices
  mount('labs/ExecutionSplitLab');
  setInput(0, 200);
  setInput(2, 24);
  const readTwapIs = () => Number(text().match(/TWAP（等量 \d+ 批）(?:最低 IS)?\+?(\d+\.\d+)\s*bps/)?.[1]);
  setInput(1, 2);
  const is2 = readTwapIs();
  setInput(1, 4);
  const is4 = readTwapIs();
  setInput(1, 12);
  const is12 = readTwapIs();
  assert.ok(is4 < is2 && is4 < is12, `Expected U-shaped IS optimum: is4(${is4}) < is2(${is2}) & is12(${is12})`);

  // 5) AlphaDecayMonitorLab: Scenario 2 defaults to 14 bps slippage and renders theoretical curve
  mount('labs/AlphaDecayMonitorLab');
  click('情景 2');
  const slipSlider = document.querySelectorAll('input[type="range"]')[0];
  assert.equal(slipSlider.value, '14');
  assert.match(text(), /零额外滑点理论/);

  // 6) E2eFaultRecoveryLab: repeated fault injection resets position cleanly so post-recovery fill stays +4
  mount('labs/E2eFaultRecoveryLab');
  click('注入断网与撤单超时');
  click('① 查单补记终态');
  click('注入断网与撤单超时');
  click('① 查单补记终态');
  assert.match(text(), /\+4 手/);
  assert.doesNotMatch(text(), /\+6 手/);

  // 7) PortfolioRiskParityLab: asymmetric correlation toggle exposes IVW != true ERC
  mount('labs/PortfolioRiskParityLab');
  click('检验 IVW ≠ 真 ERC');
  assert.match(text(), /非对称相关/);

  // 8) ExerciseQuiz: accepts equivalent Rust idioms & returns null on Chinese fullwidth punctuation
  const { grade } = load('src/components/ui/ExerciseQuiz');
  const { EXERCISES: items } = load('src/data/exercises');
  assert.equal(grade(items.R16, 'xs.len().saturating_sub(n)'), true);
  assert.equal(grade(items.R16, '(xs.len() - n)'), true);
  assert.equal(grade(items.R11, 'is_finite'), true);
  assert.equal(grade(items.R11, 'is_finite()'), true);
  assert.equal(grade(items.R08, '？'), null);

  // 9) Etf project includes Inverse-Volatility Risk Parity plan
  mount('projects/Etf');
  assert.match(text(), /逆波动率风险平价/);
});

test('regression guards for fifth-pass structural overhaul and lab fixes', () => {
  // 1) VolatilityDragLab: no double-negative "净亏 -xx%"
  mount('labs/VolatilityDragLab');
  assert.doesNotMatch(text(), /净亏 -/);

  // 2) RateGravityLab: under 5.5% hike, dividend stocks lose less than 10Y Treasury (aligning with 00C)
  mount('labs/RateGravityLab');
  click('暴力加息抗通胀');
  const chgs = [...text().matchAll(/估值变动 ([+-]?\d+\.\d+)%/g)].map((m) => Number(m[1]));
  assert.equal(chgs.length, 4);
  assert.ok(chgs[2] > chgs[1] && chgs[1] > chgs[3], `Expected dividend(${chgs[2]}) > bond(${chgs[1]}) > growth(${chgs[3]})`);

  // 3) BacktestModelsLab: default L2Queue is slightly positive and turns negative above 50ms latency
  mount('labs/BacktestModelsLab');
  const readL2 = () => [...text().matchAll(/([+-]?\d+)% 区间/g)].map((m) => Number(m[1]))[1];
  const l2Default = readL2();
  assert.ok(l2Default > 0 && l2Default < 15, `Expected slightly positive default L2Queue, got ${l2Default}%`);
  setInput(0, 60);
  assert.ok(readL2() < 0, `Expected L2Queue to turn negative at 60ms latency, got ${readL2()}%`);

  // 4) OverfittingLab: zero-alpha plateau does not claim "全部稳定盈利"
  mount('labs/OverfittingLab');
  click('参数高原');
  setInput(1, 0);
  assert.doesNotMatch(text(), /全部稳定盈利/);

  // 5) AlphaDecayMonitorLab: Scenario 2 keeps yellow execution-drift verdict even when live breaches lower band
  mount('labs/AlphaDecayMonitorLab');
  click('情景 2');
  assert.match(text(), /黄灯：假设执行成本增加/);
  assert.match(text(), /理论账本/);

  // 6) OfiAlphaLab: statistical mechanism IC depends on latency (does not collapse to 0 on a single zero-OFI tick), while net edge holds
  mount('labs/OfiAlphaLab');
  setInput(0, 10); setInput(1, 10); setInput(2, 10); setInput(3, 10);
  assert.doesNotMatch(text(), /剩余信号 IC（随延迟衰减）0\.000/);
  assert.match(text(), /HOLD（扣费后无正期望）/);

  // 7) E2eFaultRecoveryLab: step 3 blocks out-of-order resync before steps 1 & 2
  mount('labs/E2eFaultRecoveryLab');
  click('注入断网与撤单超时');
  click('③ 重建盘口快照');
  assert.match(text(), /顺序拦截/);

  // 8) OmsStateMachineLab: allows defensive CancelReq from Uncertain without unlocking
  mount('labs/OmsStateMachineLab');
  click('+ Timeout');
  click('+ CancelReq');
  assert.match(text(), /防御性撤单/);
  click('+ NewAck');
  assert.match(text(), /不能解除风险锁/);

  // 9) PaperMonitorLab: default 35 bps triggers earlier (day 17) than 10 bps baseline (day 22)
  mount('labs/PaperMonitorLab');
  assert.match(text(), /第 22 日触线/);
  assert.match(text(), /第 17 日首次触线/);

  // 10) MarketDataSyncLab: crossed book explicitly shows intercepted crossed prices
  mount('labs/MarketDataSyncLab');
  click('注入盘口倒挂');
  assert.match(text(), /100\.25 ≥ 100\.10/);
});

test('regression guards for sixth-pass comprehensive audit optimization', () => {
  // 1) TrendVsReversionLab separates bidirectional mean reversion from spot grid
  mount('labs/TrendVsReversionLab');
  assert.match(text(), /双向均值回归/);
  assert.doesNotMatch(text(), /均值回归 \/ 网格/);

  // 2) WorstCaseRiskLab reset button restores defaults so step 3 AllowReduceOnly always reproduces
  mount('labs/WorstCaseRiskLab');
  setInput(2, 5); // raise activeSell to 5
  click('重置默认');
  click('Kill Switch: 正常');
  click('切换买卖');
  setInput(4, 2);
  assert.match(text(), /AllowReduceOnly/);

  // 3) OmsStateMachineLab supports CancelReject from PendingCancel and Uncertain
  mount('labs/OmsStateMachineLab');
  click('+ NewAck');
  click('+ CancelReq');
  click('+ CancelReject');
  assert.match(text(), /合法回退至 Open/);

  // 4) AlphaDecayMonitorLab shows yellow execution-drift verdict when Scenario 1 breaches via extra slippage
  mount('labs/AlphaDecayMonitorLab');
  setInput(0, 16);
  assert.match(text(), /理论账本/);
  assert.match(text(), /暂停新增风险/);

  // 5) Etf project applies water-filling proportional inverse-vol weights under cap=40% -> [26, 40, 34]
  mount('projects/Etf');
  setInput(1, 40, 'select');
  assert.match(text(), /逆波动率风险平价264034/);

  // 6) trend.ts rejects leading-zero prices (matching Rust trend.rs) and etf.ts guards non-PSD correlation
  const { parseCloses } = load('src/lib/trend.ts');
  assert.throws(() => parseCloses('day,close\n1,0100'));
  const { volatility } = load('src/lib/etf.ts');
  assert.throws(() => volatility([40, 40, 20], -0.6));

  // 7) ExerciseQuiz warns without penalty on fullwidth ASCII operators and accepts consistent Rust method forms
  const { grade } = load('src/components/ui/ExerciseQuiz');
  const { EXERCISES: items } = load('src/data/exercises');
  for (const fw of ['＞', '－', '｜', '．']) {
    assert.equal(grade(items.R01, fw), null);
  }
  assert.equal(grade(items.R11, '.is_finite'), true);
  assert.equal(grade(items.R10, 'async move'), true);
  assert.equal(grade(items.R16, '(xs.len().saturating_sub(n))'), true);

  // 8) Upgraded Stage 7 labs keep non-auto-complete and expose loophole / 6-mode / dynamic audit features
  window.localStorage.clear();
  mount('labs/FreezeRuleLab');
  click('查看不冻结的 3 类漏洞');
  assert.match(text(), /漏洞警示/);
  assert.deepEqual(progress.loadProgress().completedLabs, []);
  mount('labs/PriceAuditLab');
  click('前导零');
  assert.match(text(), /拒绝/);
  click('尾部截断');
  assert.match(text(), /23 行/);
});

test('graduation report and dated CSV agree with independent reference numbers', () => {
  const { study, parseCloses } = load('src/lib/trend.ts');
  for (const line of ['2,100', '1,0', '1,2,3', '1,1\n1,2']) assert.throws(() => parseCloses(`day,close\n${line}`));
  const run = study();
  assert.deepEqual(run.fills.map(r => r.day), [6, 10, 14, 17, 21, 23]);
  assert.equal(run.fees, 0.617);
  assert.equal(run.split, 994.791);
  assert.equal(run.end, 976.383);
  assert.equal(study(2, 5, 0).end, 977);
  assert.equal((run.maxDrawdown * 100).toFixed(4), '2.6434');
  mount('labs/StudyReportLab');
  setInput(0, '扩大样本', 'textarea');
  const report = decodeURIComponent(document.querySelector('a[download]').href);
  assert.match(report, /扩大样本/);
  assert.match(report, /\|24\|99\|0\|0\|976.383\|/);
});

test('shuffled quizzes retain scores, lock until retry and link mistakes under a subpath', () => {
  mount('ui/ReviewDesk', { base: '/book/' });
  const first = document.querySelector('#quiz-stage-00A');
  click('必须等别人买', first);
  click('可能立即成交', first);
  assert.match(text(), /首答正确 0 · 最近正确 0/);
  click('重新作答', first); click('可能立即成交', first);
  assert.match(text(), /首答正确 0 · 最近正确 1/);
  setInput(0, 'mistakes', 'select');
  assert.match(text(), /已订正/);
  assert.match(document.querySelector('a').href, /\/book\/lessons\/00a-exchange-market-basics\/#quiz-00A$/);
  for (const option of [...document.querySelector('select').options].slice(1)) {
    setInput(0, option.value, 'select');
    assert.ok(document.querySelectorAll('[id^="quiz-stage-"]').length);
  }
});

test('fault labs require recovery, both timelines, and actual rejection cases', () => {
  mount('labs/MarketDataSyncLab');
  click('正常连续 Delta'); click('拉取全量'); click('Sequence Gap');
  assert.deepEqual(progress.loadProgress().completedLabs, []);
  click('拉取全量');
  assert.deepEqual(progress.loadProgress().completedLabs, ['lab-market-data-sync']);
  mount('labs/OmsStateMachineLab');
  click('+ CancelAck'); click('+ NewAck');
  assert.match(text(), /绝不回退 Cancelled/);
  mount('labs/SingleWriterReplayLab');
  for (let i = 0; i < 3; i++) click('单步执行');
  assert.ok(!progress.loadProgress().completedLabs.includes('lab-single-writer-replay'));
  click('Single-Writer');
  for (let i = 0; i < 3; i++) click('单步执行');
  assert.ok(progress.loadProgress().completedLabs.includes('lab-single-writer-replay'));
  mount('labs/VenueFixtureLab');
  click('零价格'); click('精度超标');
  assert.ok(!progress.loadProgress().completedLabs.includes('lab-venue-fixture'));
  click('协议字段');
  assert.ok(progress.loadProgress().completedLabs.includes('lab-venue-fixture'));
});

function answer(value) {
  setInput(0, value);
  click('核对答案');
}
const report = () => decodeURIComponent(document.querySelector('a[download]').href);

test('audit rejects conflicting fills, closes only the old position and binds approval to the mark', () => {
  const rows = load('src/components/projects/Ledger').audit(100);
  assert.deepEqual(rows.map(r => r.equity), [99998,99976,100033,100033,100033,100047]);
  assert.ok(rows.every(r => r.gap === 0));
  assert.equal(rows[5].qty, -3);
  mount('projects/Ledger');
  for(let i=0;i<6;i++) click('接收');
  answer(''); answer(2); assert.match(text(), /0\/3/);
  answer(4); answer(50); answer(47);
  assert.deepEqual(progress.loadProgress().completedProjects, ['ledger']);
  assert.match(report(), /冲突隔离/);
  setInput(0, 106, 'select');
  assert.equal(document.querySelector('a[download]'), null);
  assert.match(text(), /100029/);
});

test('recovery cannot skip checks, reuse stale permission or re-book a fill', () => {
  mount('projects/Recovery');
  const recover = () => ['模拟重启','查询撤单','补记','核对余额','拉取快照','解除急停','探测'].forEach(a=>click(a));
  click('注入'); click('解除急停'); click('探测');
  assert.match(text(),/拒单：故障锁定/);
  recover(); answer(6); answer(200); answer(1);
  assert.match(report(), /F2：买 2/);
  click('查询撤单终态');
  assert.match(text(), /验收与交付 · 0\/3/);
  assert.equal(document.querySelector('a[download]'), null);
  assert.ok(progress.loadProgress().completedProjects.includes('recovery'));
  click('注入'); recover();
  assert.match(text(), /缺少锁定期间/);
  assert.match(text(), /F2 已入账/);
  assert.equal(document.querySelector('a[download]'), null);
});

test('study freezes before reveal, respects extra delay and separates longer scenarios', () => {
  const {study,paths}=load('src/lib/trend');
  assert.throws(()=>study(2,5,10,0));
  assert.equal(study(2,5,10,2).fills[0].day,7);
  for(const scenario of Object.keys(paths).slice(1)) {
    const run=study(1,8,50,3,scenario);
    assert.equal(run.log.length,60);
    assert.equal(run.split,run.log[29].equity);
  }
  mount('projects/Trend');
  assert.doesNotMatch(text(),/976\.383/);
  click('冻结并揭晓'); answer(6); answer(977); answer('-18.408');
  assert.match(report(),/24\|99\|0\|0\|976.383/);
  click('返回探索'); assert.equal(document.querySelector('a[download]'),null);
});

test('index enhancement reconciles attribution, drift and compounding across tilts', () => {
  const {enhance}=load('src/lib/factors');
  for(const v of [0,50,60,100]) for(const w of [1,3,10]) {
    const {periods}=enhance(v,w,10);
    for(const p of periods) {
      assert.ok(Math.abs((p.gross-p.benchmark)*100-p.cost-p.active)<1e-9);
      assert.ok(Math.abs(p.rows.reduce((s,r)=>s+r.weight,0)-1)<1e-9);
      assert.ok(p.rows.every(r=>r.weight>=0));
    }
    assert.ok(Math.abs(periods[0].cost-4*w/10)<1e-9);
  }
  const {periods}=enhance(60,3,10);
  assert.deepEqual(periods[0].rows.slice(0,2).map(r=>r.name), ['H','D']);
  assert.deepEqual(periods[0].rows.slice(-2).map(r=>r.name), ['I','E']);
  mount('projects/Factors'); answer(26); answer(-8); answer(28.8);
  assert.match(report(), /复利/);
});

test('ETF grid obeys caps and funds both trade legs and fees without borrowing', () => {
  const {optimize,volatility,rebalance,shocks}=load('src/lib/etf');
  assert.deepEqual(optimize(.15,60),[15,60,25]);
  for(const cap of [40,50,60,75,100]) for(const rho of [-.2,0,.15,.6,.95]) {
    const w=optimize(rho,cap);
    assert.equal(w.reduce((a,b)=>a+b),100);
    assert.ok(w.every(n=>n>=0 && n<=cap));
    assert.ok(volatility(w,rho)<=volatility([40,40,20],rho));
    for(const shock of Object.keys(shocks)) {
      const run=rebalance(w,0,50,shock);
      assert.ok(Math.abs(run.trades.reduce((a,b)=>a+b)+run.fee)<1e-8);
      assert.ok(Math.abs(run.trades.map(Math.abs).reduce((a,b)=>a+b)*.005-run.fee)<1e-8);
      assert.ok(run.end>0);
    }
  }
  assert.equal(rebalance([40,40,20],5,10,'股债同跌').fee,0);
  mount('projects/Etf'); click('采用固定'); answer(60); answer(108200); answer(97155);
  assert.match(report(),/97155.12/);
  setInput(4,'流动性冲击','select');
  assert.equal(document.querySelector('a[download]'),null);
});

test('monthly futures convergence divides by the entry price, including backwardation', () => {
  mount('labs/VolatilityDragLab'); click('实验二');
  for (const premium of [1.8, 0, -1.5]) {
    setInput(0,premium);
    assert.ok(text().includes(`年底净值：${(100/(1+premium/100)**12).toFixed(1)}`));
  }
});

test('calculation and Rust repairs reject malformed input and keep first vs latest scores', () => {
  const {grade}=load('src/components/ui/ExerciseQuiz');
  const {EXERCISES:items}=load('src/data/exercises');
  for(const item of Object.values(items)) {
    for(const s of 'answer' in item?[String(item.answer)]:item.fixes) assert.equal(grade(item,s),true);
    assert.equal(grade(item,' '),null);
  }
  for(const bad of ['0x8','8%','8e0','NaN','Infinity']) assert.equal(grade(items['00A'],bad),null);
  assert.equal(grade(items['02'],'−0.15'),true);
  assert.equal(grade(items.R16,'xs.len()-n'),true);
  assert.equal(grade(items.R10,'mo ve'),false);
  assert.equal(grade(items.R18,'..=i'),false);
  assert.equal(grade(items.R18,'. .i'),false);
  mount('ui/ReviewDesk', {base:'/book/'});
  const first=document.querySelector('#quiz-practice-00A');
  setInput(0,'8份'); click('提交答案',first);
  assert.deepEqual(progress.loadProgress().attempts,{});
  setInput(0,4); click('提交答案',first); click('重新作答',first);
  setInput(0,8); click('提交答案',first);
  assert.deepEqual(progress.loadProgress().attempts['practice-00A'],{first:false,latest:true});
  setInput(0,'r0','select'); setInput(0,'&[i64]'); click('提交答案');
  assert.equal(progress.loadProgress().attempts['practice-R00'].first,true);
  setInput(0,'mistakes','select'); assert.match(text(), /重做填空或纠错题/);
});

test('dashboard counts attempted questions only and targets the actual weak item', () => {
  const {summarize}=load('src/lib/learning');
  progress.recordAnswer('01',false); progress.recordAnswer('01',true);
  progress.recordAnswer('practice-01',false); progress.markProjectComplete('ledger');
  const {byGroup,pending}=summarize(progress.loadProgress());
  assert.equal(byGroup.reduce((s,g)=>s+g.total,0),200);
  assert.deepEqual(pending.map(t=>t.id),['practice-01']);
  mount('ui/Dashboard',{base:'/book/'});
  assert.ok([...document.querySelectorAll('a')].some(a => a.getAttribute('href') === '/book/review/?group=s1&question=practice-01'));
  assert.match(text(), /已通过/);
  const rows=document.querySelectorAll('tbody tr');
  assert.equal(rows.length,14);
  assert.match(rows[0].textContent,/——/);
  assert.match(rows[1].textContent,/0%50%/);
  click('仅 Rust'); assert.match(text(), /最近答错 0 道，首答错误后已订正 0 道/);
  click('仅交易'); assert.match(text(), /最近答错 1 道，首答错误后已订正 1 道/);
  act(()=>progress.resetProgress());
  assert.doesNotMatch(text(), /已通过/);
});

test('backup round-trips every progress field, rejects bad ids and rolls back quota failures', () => {
  const {snapshot,parseBackup}=load('src/lib/backup');
  const ids={labs:['lab-order-book'],concepts:['r02-btreemap']};
  const slug='01-order-book-impact';
  progress.toggleLessonComplete(slug); progress.markProjectComplete('ledger');
  progress.markTermExplored('tick-size'); progress.markLabComplete(ids.labs[0]);
  progress.toggleRustChapterComplete('r02-order-book-sync'); progress.markRustConceptExplored(ids.concepts[0]);
  progress.recordAnswer('practice-R18',false); progress.recordAnswer('practice-R18',true);
  progress.recordLastVisited('lesson',slug); progress.recordLastVisited('rust','r02-order-book-sync');
  const data=snapshot();
  const read=raw=>parseBackup(raw,ids);
  const decoded=read(JSON.stringify(data));
  for (const mutate of [
    b=>b.version++, b=>b.progress.completedProjects.push('unknown'), b=>b.progress.completedLessons.push(slug),
    b=>b.progress.exploredRustConcepts=[null], b=>b.progress.completedLabs=['invalid'], b=>delete b.progress.exploredTerms,
    b=>b.progress.attempts['99']={first:true,latest:true}, b=>b.progress.attempts['practice-R18'].latest=1,
    b=>b.lastVisited.rustSlug='../bad', b=>b.progress.attempts=[], b=>b.progress.completedLessons='bad',
    b=>b.extra='x'.repeat(262144),
  ]) {
    const copy=structuredClone(data); mutate(copy); assert.throws(()=>read(JSON.stringify(copy)));
  }
  assert.throws(()=>read('{')); assert.deepEqual(snapshot(),data);
  progress.resetProgress(); progress.recordLastVisited('rust','r00-getting-started');
  const old=snapshot();
  const proto=window.Storage.prototype, original=proto.setItem;
  try {
    proto.setItem=function(key,value){
      if(key==='quant-interactive-progress-v1') throw Error('quota');
      original.call(this,key,value);
    };
    assert.equal(progress.restoreProgress(decoded.progress,decoded.lastVisited),false);
    assert.deepEqual(snapshot(),old);
  } finally {proto.setItem=original;}
  assert.equal(progress.restoreProgress(decoded.progress,decoded.lastVisited),true);
  assert.deepEqual(snapshot(),data);
});


test('export does not silently replace unreadable storage with an empty backup', () => {
  const {snapshot}=load('src/lib/backup');
  const key='quant-interactive-progress-v1';
  window.localStorage.setItem(key,'{bad');
  assert.throws(()=>snapshot());
  assert.deepEqual(progress.loadProgress().completedLabs,[]);
  window.localStorage.setItem(key,JSON.stringify({completedLabs:['lab-order-book']}));
  assert.deepEqual(snapshot().progress.completedProjects,[]);
  assert.deepEqual(snapshot().progress.completedLabs,['lab-order-book']);
  const proto=window.Storage.prototype, original=proto.getItem;
  try {
    proto.getItem=()=>{throw Error('denied')};
    assert.throws(()=>snapshot(),/denied/);
  } finally {proto.getItem=original;}
});

test('seventh-pass audit fixes: OMS parity, report metrics, completion guards, and lab math', () => {
  // OMS: CancelReject after cancel-timeout Uncertain must not let a late NewAck unlock
  freshMount('labs/OmsStateMachineLab');
  click('+ NewAck'); click('+ CancelReq'); click('+ Timeout'); click('+ CancelReject'); click('+ NewAck');
  assert.match(text(), /当前状态Uncertain/);
  assert.match(text(), /重传的 NewAck 不能证明当前状态/);
  assert.deepEqual(progress.loadProgress().completedLabs, []);

  // Two NewAck clicks no longer complete; Uncertain followed by an authoritative terminal report does
  freshMount('labs/OmsStateMachineLab');
  click('+ NewAck'); click('+ NewAck');
  assert.deepEqual(progress.loadProgress().completedLabs, []);
  click('+ Timeout'); click('+ CancelAck');
  assert.deepEqual(progress.loadProgress().completedLabs, ['lab-oms-state-machine']);

  // Second Timeout after a partial fill upgrades the PendingNew origin to Working
  freshMount('labs/OmsStateMachineLab');
  click('+ Timeout'); click('+ PartialFill'); click('+ Timeout'); click('+ NewAck');
  assert.match(text(), /当前状态Uncertain/);
  assert.match(text(), /重传的历史 NewAck 不能证明订单仍存活/);

  // Preset replay alone must not complete the lab
  window.localStorage.clear();
  freshMount('labs/OmsStateMachineLab');
  click('超时 → Uncertain 锁');
  assert.deepEqual(progress.loadProgress().completedLabs, []);

  // StudyReportLab uses peak-day deployment (D7 = 110) and max peak-to-trough drawdown
  mount('labs/StudyReportLab');
  assert.match(text(), /峰值日持仓市值 110 元的比例为 24\.1%/);
  assert.doesNotMatch(text(), /23\.9%/);

  // WorstCaseRiskLab reset alone must not complete
  window.localStorage.clear();
  mount('labs/WorstCaseRiskLab');
  click('重置默认');
  assert.deepEqual(progress.loadProgress().completedLabs, []);
  setInput(0, 5);
  assert.deepEqual(progress.loadProgress().completedLabs, ['lab-worst-case-risk']);

  // AlphaDecayMonitorLab scenario 2 at 0 bps shows the neutral zero-slippage verdict
  mount('labs/AlphaDecayMonitorLab');
  click('情景 2'); setInput(0, 0);
  assert.match(text(), /绿灯：当前额外滑点 0 bps/);
  assert.doesNotMatch(text(), /假设执行成本增加/);

  // BackpressureLatencyLab at 100% load reports saturation/backpressure, not "not yet capped"
  mount('labs/BackpressureLatencyLab');
  click('有界阻塞'); setInput(1, 2500); setInput(0, 2500);
  assert.match(text(), /100% 饱和临界点/);
  assert.match(text(), /触顶反压/);
  assert.doesNotMatch(text(), /尚未触顶反压/);

  // RateGravityLab lower rate shows a positive magnitude
  mount('labs/RateGravityLab');
  click('大放水低利率（1.0%）');
  assert.match(text(), /降息 2\.00%/);
  assert.doesNotMatch(text(), /降息 -/);

  // Overfitting expected max normal is exact at N=2 and calibrated at N=3/100
  const { expectedMaxNormal } = load('src/components/labs/OverfittingLab');
  assert.ok(Math.abs(expectedMaxNormal(2) - 1 / Math.sqrt(Math.PI)) < 1e-12);
  assert.ok(Math.abs(expectedMaxNormal(3) - 0.8463) < 0.02);
  assert.ok(Math.abs(expectedMaxNormal(100) - 2.5076) < 0.05);
  assert.ok(expectedMaxNormal(500) > expectedMaxNormal(100));

  // StudyLab and CompoundReturnsLab clear their changed markers on restore
  mount('labs/MovingAverageLab');
  setInput(0, 100); setInput(1, 1);
  assert.match(text(), /已比较全部变量/);
  click('恢复参数');
  assert.match(text(), /0\/2/);
  assert.doesNotMatch(text(), /已比较全部变量/);
  mount('labs/CompoundReturnsLab');
  setInput(0, 20); setInput(1, 30);
  assert.match(text(), /已比较全部变量/);
  click('恢复参数');
  assert.match(text(), /0\/2/);
  assert.doesNotMatch(text(), /已比较全部变量/);

  // etf/factors reject malformed direct calls
  const etf = load('src/lib/etf');
  assert.throws(() => etf.volatility([50, 50], 0));
  assert.throws(() => etf.volatility([120, 0, 0], 0));
  assert.throws(() => etf.optimize(0, 120));
  assert.throws(() => etf.rebalance([40, 40, 20], -1, 10, '股债同跌'));
  assert.throws(() => etf.rebalance([40, 40, 20], 1, 10, '不存在'));
  const factors = load('src/lib/factors');
  assert.throws(() => factors.enhance(101, 3, 10));
  assert.throws(() => factors.enhance(60, 11, 10));
  assert.throws(() => factors.enhance(60, 3, -1));
});

test('CandlestickLab requires all three lesson experiments including completed playback', () => {
  mount('labs/CandlestickLab');
  click('实验二'); click('5 分钟周期');
  click('实验三');
  for (const name of ['光头光脚大阳线', '长上影线', '长下影线', '十字星']) click(name);
  click('实验一'); click('路径 A'); click('路径 B');
  assert.deepEqual(progress.loadProgress().completedLabs, []);

  let intervalCb = null;
  const originalSetInterval = window.setInterval;
  const originalClearInterval = window.clearInterval;
  window.setInterval = (fn) => { intervalCb = fn; return 1; };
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

test('backup export sanitizes legacy local fields and unknown ids', () => {
  const { snapshot, parseBackup } = load('src/lib/backup');
  const ids = { labs: ['lab-order-book'], concepts: ['r02-btreemap'] };
  window.localStorage.setItem('quant-interactive-progress-v1', JSON.stringify({
    completedLabs: ['lab-order-book', 'legacy-lab'],
    exploredRustConcepts: ['r02-btreemap', 'legacy-concept'],
    completedLessons: ['01-order-book-impact', 'legacy-lesson'],
    completedProjects: ['ledger', 'legacy-project'],
    exploredTerms: ['tick-size', 'legacy-term'],
    attempts: {
      '01': { first: true, latest: true },
      '99': { first: true, latest: true },
      'practice-R18': { first: false, latest: true, extra: 1 },
    },
    extraField: 'legacy',
  }));
  window.localStorage.setItem('quant-last-visited-v1', JSON.stringify({
    lessonSlug: '01-order-book-impact',
    rustSlug: '../bad',
    extra: true,
  }));
  const parsed = parseBackup(JSON.stringify(snapshot(ids)), ids);
  assert.deepEqual(parsed.progress.completedLabs, ['lab-order-book']);
  assert.deepEqual(parsed.progress.exploredRustConcepts, ['r02-btreemap']);
  assert.deepEqual(parsed.progress.completedLessons, ['01-order-book-impact']);
  assert.deepEqual(parsed.progress.completedProjects, ['ledger']);
  assert.deepEqual(parsed.progress.exploredTerms, ['tick-size']);
  assert.deepEqual(Object.keys(parsed.progress.attempts), ['01', 'practice-R18']);
  assert.deepEqual(parsed.progress.attempts['practice-R18'], { first: false, latest: true });
  assert.deepEqual(parsed.lastVisited, { lessonSlug: '01-order-book-impact' });
  assert.equal('extraField' in parsed.progress, false);
});

test('ProgressBackup exports sanitized records and reports success', () => {
  const { parseBackup } = load('src/lib/backup');
  const ids = { labs: ['lab-order-book'], concepts: ['r02-btreemap'] };
  window.localStorage.setItem('quant-interactive-progress-v1', JSON.stringify({
    completedLabs: ['lab-order-book', 'legacy-lab'],
    extra: 1,
  }));
  mount('ui/ProgressBackup', { ids });
  let downloaded = null;
  const proto = window.HTMLAnchorElement.prototype;
  const originalClick = proto.click;
  proto.click = function () { downloaded = this.href; };
  try {
    click('导出学习记录');
  } finally {
    proto.click = originalClick;
  }
  assert.match(text(), /已请求下载/);
  assert.ok(downloaded?.startsWith('data:application/json'));
  const raw = decodeURIComponent(downloaded.slice(downloaded.indexOf(',') + 1));
  assert.deepEqual(parseBackup(raw, ids).progress.completedLabs, ['lab-order-book']);
});

test('CommandPalette replays queued opens, lazy-loads indexes, and keeps listbox semantics', async () => {
  window.__quantPaletteQueue = ['glossary'];
  const { default: CommandPalette } = load('src/components/ui/CommandPalette.tsx');
  await act(async () => {
    root.render(createElement(CommandPalette, { baseUrl: '/book/' }));
  });
  for (let i = 0; i < 10 && !/（0\/150）/.test(text()); i++) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  }
  assert.match(text(), /小白术语词典（0\/150）/);
  assert.match(text(), /最小价格变动单位 Tick/);
  assert.ok(
    [...document.querySelectorAll('button')].some((b) => b.textContent.includes('最小价格变动单位 Tick')),
    'Glossary cards must expose a keyboard-focusable button',
  );

  click('⌘K 全站检索');
  const input = document.querySelector('input[role="combobox"]');
  assert.ok(input);
  assert.equal(input.getAttribute('aria-controls'), 'quant-palette-results');
  assert.ok(document.querySelector('[role="listbox"]'));
  const active = document.querySelector('[role="option"][aria-selected="true"]');
  assert.ok(active);
  assert.equal(input.getAttribute('aria-activedescendant'), active.id);
  assert.match(active.getAttribute('href'), /^\/book\/lessons\/[a-z0-9-]+\/$/);
  window.__quantPaletteQueue = [];
});

test('AnnotatedCode and Term mark concepts explored and expose explanations', async () => {
  mount('ui/AnnotatedCode', {
    title: '示例',
    code: 'let x: i64 = 1;',
    annotations: [{ id: 'r01-newtype', match: 'i64', label: 'i64', plain: '整数类型', guard: '防止浮点误差' }],
  });
  click('i64');
  assert.deepEqual(progress.loadProgress().exploredRustConcepts, ['r01-newtype']);
  assert.match(text(), /防止浮点误差/);

  mount('ui/Term', { id: 'tick-size', children: '最小价格变动单位 Tick' });
  click('最小价格变动单位 Tick');
  assert.deepEqual(progress.loadProgress().exploredTerms, ['tick-size']);
  // The glossary index is loaded on demand; wait for the dynamic import to settle.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  assert.match(text(), /每次有效报价变化的基本刻度/);
});

test('quiz controls stay focusable after answering and ExerciseQuiz moves focus to retry', () => {
  const { EXERCISES } = load('src/data/exercises');
  mount('ui/ExerciseQuiz', { item: EXERCISES['00A'], id: 'practice-00A' });
  setInput(0, 4);
  click('提交答案');
  assert.equal(document.activeElement?.textContent, '重新作答（保留首答）');
  assert.equal(document.querySelector('input').readOnly, true);

  mount('ui/PredictQuiz', {
    quizId: 'focus-test',
    question: '测试题？',
    options: [{ label: 'A', text: '甲' }, { label: 'B', text: '乙' }],
    correctIndex: 0,
    explanation: '解释',
  });
  click('甲');
  const options = [...document.querySelectorAll('button')].filter(
    (b) => b.textContent.includes('甲') || b.textContent.includes('乙'),
  );
  assert.equal(options.length, 2);
  assert.ok(options.every((b) => b.getAttribute('aria-disabled') === 'true' && !b.disabled));
});

test('eighth-pass audit optimization: labs, grading, ETF risk parity, review desk, and search ranking', async () => {
  // PortfolioRiskParityLab locks correlation slider in asymmetric mode
  mount('labs/PortfolioRiskParityLab');
  const corrSlider = () => document.querySelectorAll('input[type="range"]')[0];
  assert.equal(corrSlider().disabled, false);
  click('检验 IVW ≠ 真 ERC');
  assert.equal(corrSlider().disabled, true);
  assert.match(text(), /已锁定（A\/B 0\.85, C 0）/);

  // MarketDataSyncLab does not claim valid book when stalled after sequence gap
  mount('labs/MarketDataSyncLab');
  click('注入 Sequence Gap');
  click('注入行情卡顿');
  assert.match(text(), /盘口已处于作废状态，同时叠加行情心跳滞后/);
  assert.doesNotMatch(text(), /盘口结构有效但数据已过期/);

  // AlphaDecayMonitorLab scenario 1 at default 0 bps matches theoretical NAV 99.0
  mount('labs/AlphaDecayMonitorLab');
  assert.match(text(), /零额外滑点理论（99\.0）/);
  assert.match(text(), /模拟实盘（99\.0）/);
  assert.match(text(), /\+0 bps/);

  // PerformanceRatiosLab 3rd slider (r_f) reduces Sharpe and Sortino
  mount('labs/PerformanceRatiosLab');
  const getSharpe = () => Number(text().match(/夏普\s+([-\d.]+)/)[1]);
  const getSortino = () => Number(text().match(/Sortino\s+([-\d.]+)/)[1]);
  const sharpe0 = getSharpe();
  const sortino0 = getSortino();
  setInput(2, 6);
  assert.ok(getSharpe() < sharpe0, 'higher risk-free rate must reduce Sharpe');
  assert.ok(getSortino() < sortino0, 'higher risk-free rate must reduce Sortino');
  assert.match(text(), /无风险利率/);

  // CompoundReturnsLab -50% / +100% preset recovers exactly to 100.000
  mount('labs/CompoundReturnsLab');
  click('−50% / +100%');
  assert.match(text(), /期末 100\.000 元/);
  assert.match(text(), /累计收益 0\.000%/);

  // MarketBasicsLab supports exceeding total ask depth (88) with partial fill notice
  mount('labs/MarketBasicsLab');
  setInput(0, 100);
  assert.match(text(), /合计只有 88 斤已被你扫空/);
  assert.match(text(), /剩下 12 斤因流动性不足未能成交/);

  // ExerciseQuiz grading tolerances, full-width minus & rejection of full-width code chars
  const { grade } = load('src/components/ui/ExerciseQuiz');
  const { EXERCISES: items } = load('src/data/exercises');
  assert.equal(grade(items['02'], '－0.15'), true);
  assert.equal(grade(items.R13, 'then()'), true);
  assert.equal(grade(items.R13, '.then()'), true);
  assert.equal(grade(items.R10, 'async  move'), true);
  assert.equal(grade(items.R02, '. checked_add(1)'), true);
  assert.equal(grade(items.R16, 'xs.len() - n..'), true);
  assert.equal(grade(items.R20, 'a.eq(b)'), true);
  assert.equal(grade(items.R10, 'ａsync move'), null);
  assert.equal(grade(items.R10, 'async\u3000move'), null);
  assert.equal(grade(items.R18, '. .i'), false);

  // ETF weight sum enforcement, riskContributions, and cap truncation warning
  const etf = load('src/lib/etf');
  assert.throws(() => etf.volatility([50, 50, 50], 0.15));
  assert.throws(() => etf.rebalance([30, 30, 30], 1, 10, '股债同跌'));
  const rc = etf.riskContributions([26, 40, 34], 0.15);
  assert.ok(Math.abs(rc.reduce((a, b) => a + b, 0) - 100) < 1e-6);
  assert.ok(Math.max(...rc) - Math.min(...rc) > 10, 'capped weights should not have equal risk contributions');
  mount('projects/Etf');
  assert.match(text(), /风险贡献/);
  setInput(1, '40', 'select');
  assert.match(text(), /单项上限 40% 截断了低波债券/);

  // ReviewDesk shows question-kind badges, dual-track label, and scope note
  window.localStorage.clear();
  progress.recordAnswer('00A', false);
  progress.recordAnswer('stage-00A', false);
  progress.recordAnswer('practice-00A', false);
  progress.recordAnswer('practice-R00', false);
  mount('ui/ReviewDesk', { base: '/book/' });
  assert.match(text(), /仅计本页阶段题与填空\/纠错/);
  setInput(0, 'mistakes', 'select');
  assert.match(text(), /章内自测/);
  assert.match(text(), /阶段题/);
  assert.match(text(), /计算填空/);
  assert.match(text(), /Rust 纠错/);
  assert.match(text(), /第 01 课（00A）/);

  // CommandPalette ranks exact lessonCode match [11] above sequential lesson #11 [05B], and indexes projects/
  window.__quantPaletteQueue = ['search'];
  const { default: CommandPalette } = load('src/components/ui/CommandPalette.tsx');
  await act(async () => {
    root.render(createElement(CommandPalette, { baseUrl: '/book/' }));
  });
  for (let i = 0; i < 10 && !document.querySelector('[role="option"]'); i++) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  }
  const input = document.querySelector('input[role="combobox"]');
  setInput(0, '11');
  const firstOption = document.querySelector('[role="option"]');
  assert.ok(firstOption, 'search for 11 must return options');
  assert.match(firstOption.textContent, /代号 \[11\]/);
  assert.equal(input.value, '11');
  setInput(0, '实践项目中心');
  assert.ok(
    [...document.querySelectorAll('[role="option"]')].some((o) => o.getAttribute('href') === '/book/projects/'),
    'CommandPalette must index /projects/',
  );
  window.__quantPaletteQueue = [];
});

test('existing exposure breaches forbid opening the opposite side, not strict reductions', () => {
  freshMount('labs/WorstCaseRiskLab');
  setInput(0, 0); setInput(1, 8); setInput(3, 7); click('切换买卖');
  assert.match(text(), /已有敞口超限.*拒绝下单.*ExistingExposure/);
  setInput(0, 4);
  assert.match(text(), /已有敞口超限.*仅放行严格减仓/);
});

test('holdout stays masked even on truncation; chart and development replay ignore future closes', () => {
  freshMount('labs/PriceAuditLab'); click('尾部截断');
  assert.match(text(), /23,—/); assert.doesNotMatch(text(), /20,104|21,102|22,98|23,96/);
  freshMount('labs/ValidationLab');
  const svg = document.querySelector('svg').outerHTML;
  const { closes } = load('src/lib/trend.ts');
  const tail = closes.slice(12);
  try {
    closes.fill(99999, 12);
    freshMount('labs/ValidationLab');
    assert.equal(document.querySelector('svg').outerHTML, svg);
  } finally { closes.splice(12, 12, ...tail); }
  freshMount('labs/ValidationLab'); click('按登记的');
  freshMount('projects/Trend'); assert.match(text(), /本路径样本外已揭晓 1 次/);
  click('冻结并揭晓'); assert.match(text(), /仅作探索记录/);
  freshMount('labs/ValidationLab'); assert.match(text(), /已揭晓 2 次.*再测仅作探索/);
  progress.resetProgress(); freshMount('labs/ValidationLab'); assert.match(text(), /已揭晓 0 次/);
});

test('study audit detects first broken day and rechecks every available path and setting', () => {
  const { paths, study } = load('src/lib/trend.ts');
  const { auditStudy, literalNote, verdict } = load('src/lib/studyAudit.ts');
  let rows = 0;
  for (const [path, prices] of Object.entries(paths)) for (const fast of [1, 2, 3])
    for (const slow of [4, 5, 6, 8, 12]) for (const lag of [1, 2, 3]) for (const bps of [0, 5, 10, 20, 50, 100]) {
      const result = study(fast, slow, bps, lag, path);
      assert.equal(auditStudy(result, prices, fast, slow, bps, lag).error, undefined);
      rows += result.log.length;
    }
  assert.equal(rows, 38880);
  const result = study();
  assert.deepEqual(auditStudy(result), { from: 7, to: 23, loss: 26.51, gross: -23 });
  result.split = 1000;
  assert.match(auditStudy(result).error, /D12/);
  result.log[5].fee = 0;
  assert.match(auditStudy(result).error, /D6/);
  assert.match(verdict(0), /未支持/); assert.match(verdict(1), /超过/);
  const note = '手数 < 1 或 价格 > 110\n<script>0</script>\n```';
  assert.equal(literalNote(note).replace(/^    /gm, ''), note);
  freshMount('labs/StudyReportLab'); setInput(0, note, 'textarea');
  assert.ok(decodeURIComponent(document.querySelector('a[download]').href).includes(literalNote(note)));
});

test('storage failure keeps quiz feedback without reporting a successful write', () => {
  const proto = window.Storage.prototype, original = proto.setItem;
  try {
    proto.setItem = () => { throw Error('quota'); };
    freshMount('ui/PredictQuiz', { quizId:'01', question:'?', options:[{ label:'A', text:'选择此项' }], correctIndex:0, explanation:'解析' });
    click('选择此项'); assert.match(text(), /本次作答未保存.*解析/);
    freshMount('ui/ExerciseQuiz', { id:'practice-01', item:{ answer:2, unit:'元', question:'1+1' } });
    setInput(0, 2); click('提交答案'); assert.match(text(), /本次作答未保存/);
    assert.deepEqual(progress.loadProgress().attempts, {});
  } finally { proto.setItem = original; }
});

test('fees reconcile to actual ETF orders even at the commission boundary', () => {
  const { rebalance } = load('src/lib/etf');
  for (const weights of [[99,1,0], [1,98,1], [25,35,40], [0,0,100]]) {
    for (const bps of [0, 50, 9900, 9999, 10000]) {
      const r = rebalance(weights, 0, bps, '股债同跌');
      const fee = r.trades.reduce((s,n) => s + Math.abs(n), 0) * bps / 10000;
      assert.ok(Math.abs(r.fee - fee) < 1e-8 && r.net > 0);
    }
  }
});

test('ledger project and Rust consume the same six execution facts and expected equities', () => {
  const receipts = load('code/fixtures/ledger.json');
  const { audit } = load('src/components/projects/Ledger');
  assert.deepEqual(audit(100).map(row => row.equity), receipts.map(row => row.equityAt100));
});

test('search indexes once, keeps exact codes ahead of reading order and updates progress independently', () => {
  const { buildSearchIndex, search } = load('src/lib/search');
  const { CURRICULUM: curriculum, formatLessonOrder } = load('src/data/curriculum');
  const { RUST_CURRICULUM: rustCurriculum } = load('src/data/rustCurriculum');
  const index = buildSearchIndex({ curriculum, formatLessonOrder, rustCurriculum, glossary: [], projects: [] }, '/book/', true);
  const results = query => search(index, query, [], []);
  assert.equal(results('')[0].badge, 'R00');
  assert.equal(results('  r02 ')[0].href, '/book/rust/r02-order-book-sync/');
  assert.match(results('11')[0].subtitle, /代号 \[11\]/);
  assert.equal(results('#11')[0].badge, '11');
  assert.equal(search(index, 'r02', [], ['r02-order-book-sync'])[0].done, true);
  assert.equal(results('r02')[0].done, false);
});
