import assert from 'node:assert/strict';
import { test } from 'node:test';
import { click, document, freshMount, mount, progress, setSlider, slider, text } from './ui-harness.mjs';

test('BackpressureLatencyLab: lesson examples and boundary values', () => {
  mount('labs/BackpressureLatencyLab');
  click('有界阻塞');
  assert.match(text(), /反压阻塞上游读线程/);
  click('丢旧保新');
  assert.match(text(), /物理下界/);
});

test('BackpressureLatencyLab: sub-critical 90% load shows positive queue backlog under unbounded FIFO', () => {
  mount('labs/BackpressureLatencyLab');
  setSlider('策略线程吞吐上限', 2500);
  setSlider('行情洪峰速率', 2250);
  assert.doesNotMatch(text(), /队列积压量0 条/);
});

test('BackpressureLatencyLab: burst slider step=50 reaches 2400', () => {
  mount('labs/BackpressureLatencyLab');
  const burstSlider = slider('行情洪峰速率');
  assert.equal(burstSlider.step, '50');
  setSlider('行情洪峰速率', 2400);
  assert.match(text(), /2400 msg\/s/);
});

test('BackpressureLatencyLab: consistent end-to-end bounded-block P50, monotonic 96%-100%, drop-oldest conservation', () => {
  mount('labs/BackpressureLatencyLab');
  click('有界阻塞');
  assert.match(text(), /端到端 P50 约 \d{3,} ms/);
  click('丢旧保新');
  assert.match(text(), /保留最新 16 条、丢弃 4484 条陈旧帧（严格守恒）/);
  click('无界队列');
  setSlider('策略线程吞吐上限', 2500);
  setSlider('行情洪峰速率', 2400);
  const p99At2400 = Number(text().match(/P99 顶到 (\d+\.\d+) ms/)?.[1]);
  setSlider('行情洪峰速率', 2450);
  const p99At2450 = Number(text().match(/P99 顶到 (\d+\.\d+) ms/)?.[1]);
  setSlider('行情洪峰速率', 2500);
  const p99At2500 = Number(text().match(/P99 已冲至 (\d+\.\d+) ms/)?.[1]);
  assert.ok(
    p99At2400 < p99At2450 && p99At2450 < p99At2500,
    `Expected monotonic P99: ${p99At2400} < ${p99At2450} < ${p99At2500}`,
  );
});

test('BackpressureLatencyLab at 100% load reports saturation/backpressure, not "not yet capped"', () => {
  mount('labs/BackpressureLatencyLab');
  click('有界阻塞');
  setSlider('策略线程吞吐上限', 2500);
  setSlider('行情洪峰速率', 2500);
  assert.match(text(), /100% 饱和临界点/);
  assert.match(text(), /触顶反压/);
  assert.doesNotMatch(text(), /尚未触顶反压/);
});

test('E2eFaultRecoveryLab: real stateful fault injection, Fail-Closed reject, and 3-step recovery', () => {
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
});

test('E2eFaultRecoveryLab: probing before fault injection must not unlock or complete the lab', () => {
  mount('labs/E2eFaultRecoveryLab');
  click('发送探测单');
  assert.match(text(), /系统尚未注入故障/);
  assert.deepEqual(progress.loadProgress().completedLabs, []);
});

test('E2eFaultRecoveryLab: repeated fault injection resets position cleanly so post-recovery fill stays +4', () => {
  mount('labs/E2eFaultRecoveryLab');
  click('注入断网与撤单超时');
  click('① 查单补记终态');
  click('注入断网与撤单超时');
  click('① 查单补记终态');
  assert.match(text(), /\+4 手/);
  assert.doesNotMatch(text(), /\+6 手/);
});

test('E2eFaultRecoveryLab: step 3 blocks out-of-order resync before steps 1 & 2', () => {
  mount('labs/E2eFaultRecoveryLab');
  click('注入断网与撤单超时');
  click('③ 重建盘口快照');
  assert.match(text(), /顺序拦截/);
});

test('MarketDataSyncLab: crossed book explicitly shows intercepted crossed prices', () => {
  mount('labs/MarketDataSyncLab');
  click('注入盘口倒挂');
  assert.match(text(), /100\.25 ≥ 100\.10/);
});

test('MarketDataSyncLab: fault recovery and completion', () => {
  mount('labs/MarketDataSyncLab');
  click('正常连续 Delta');
  click('拉取全量');
  click('Sequence Gap');
  assert.deepEqual(progress.loadProgress().completedLabs, []);
  click('拉取全量');
  assert.deepEqual(progress.loadProgress().completedLabs, ['lab-market-data-sync']);
});

test('MarketDataSyncLab does not claim valid book when stalled after sequence gap', () => {
  mount('labs/MarketDataSyncLab');
  click('注入 Sequence Gap');
  click('注入行情卡顿');
  assert.match(text(), /盘口已处于作废状态，同时叠加行情心跳滞后/);
  assert.doesNotMatch(text(), /盘口结构有效但数据已过期/);
});

test('OmsStateMachineLab: lesson examples and boundary values', () => {
  mount('labs/OmsStateMachineLab');
  click('+ NewAck');
  click('+ CancelReq');
  click('+ Timeout');
  click('+ NewAck');
  assert.match(text(), /Uncertain.*NewAck.*不能解除/);
});

test('OmsStateMachineLab: cancel-timeout Uncertain keeps lock on PartialFill, rejects Reject, and Open absorbs duplicate NewAck', () => {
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
});

test('OmsStateMachineLab: DupFill is disabled before any fill and enabled after a fill', () => {
  mount('labs/OmsStateMachineLab');
  const dupBtnBefore = [...document.querySelectorAll('button')].find((b) =>
    b.textContent.includes('DupFill'),
  );
  assert.ok(dupBtnBefore?.disabled, 'DupFill should be disabled before any fill occurs');
  click('+ PartialFill');
  const dupBtnAfter = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('DupFill'));
  assert.equal(dupBtnAfter?.disabled, false);
});

test('OmsStateMachineLab: allows defensive CancelReq from Uncertain without unlocking', () => {
  mount('labs/OmsStateMachineLab');
  click('+ Timeout');
  click('+ CancelReq');
  assert.match(text(), /防御性撤单/);
  click('+ NewAck');
  assert.match(text(), /不能解除风险锁/);
});

test('OmsStateMachineLab supports CancelReject from PendingCancel and Uncertain', () => {
  mount('labs/OmsStateMachineLab');
  click('+ NewAck');
  click('+ CancelReq');
  click('+ CancelReject');
  assert.match(text(), /合法回退至 Open/);
});

test('OmsStateMachineLab: fault recovery and completion', () => {
  mount('labs/OmsStateMachineLab');
  click('+ CancelAck');
  click('+ NewAck');
  assert.match(text(), /绝不回退 Cancelled/);
});

test('OmsStateMachineLab: OMS: CancelReject after cancel-timeout Uncertain must not let a late NewAck unlock', () => {
  freshMount('labs/OmsStateMachineLab');
  click('+ NewAck');
  click('+ CancelReq');
  click('+ Timeout');
  click('+ CancelReject');
  click('+ NewAck');
  assert.match(text(), /当前状态Uncertain/);
  assert.match(text(), /重传的 NewAck 不能证明当前状态/);
  assert.deepEqual(progress.loadProgress().completedLabs, []);
});

test('OmsStateMachineLab: Two NewAck clicks no longer complete; Uncertain followed by an authoritative terminal report does', () => {
  freshMount('labs/OmsStateMachineLab');
  click('+ NewAck');
  click('+ NewAck');
  assert.deepEqual(progress.loadProgress().completedLabs, []);
  click('+ Timeout');
  click('+ CancelAck');
  assert.deepEqual(progress.loadProgress().completedLabs, ['lab-oms-state-machine']);
});

test('OmsStateMachineLab: Second Timeout after a partial fill upgrades the PendingNew origin to Working', () => {
  freshMount('labs/OmsStateMachineLab');
  click('+ Timeout');
  click('+ PartialFill');
  click('+ Timeout');
  click('+ NewAck');
  assert.match(text(), /当前状态Uncertain/);
  assert.match(text(), /重传的历史 NewAck 不能证明订单仍存活/);
});

test('OmsStateMachineLab: Preset replay alone must not complete the lab', () => {
  freshMount('labs/OmsStateMachineLab');
  click('超时 → Uncertain 锁');
  assert.deepEqual(progress.loadProgress().completedLabs, []);
});

test('SingleWriterReplayLab: fault recovery and completion', () => {
  mount('labs/SingleWriterReplayLab');
  for (let i = 0; i < 3; i++) click('单步执行');
  assert.ok(!progress.loadProgress().completedLabs.includes('lab-single-writer-replay'));
  click('Single-Writer');
  for (let i = 0; i < 3; i++) click('单步执行');
  assert.ok(progress.loadProgress().completedLabs.includes('lab-single-writer-replay'));
});

test('VenueFixtureLab: fault recovery and completion', () => {
  mount('labs/VenueFixtureLab');
  click('零价格');
  click('精度超标');
  assert.ok(!progress.loadProgress().completedLabs.includes('lab-venue-fixture'));
  click('协议字段');
  assert.ok(progress.loadProgress().completedLabs.includes('lab-venue-fixture'));
});

test('WorstCaseRiskLab: lesson examples and boundary values', () => {
  mount('labs/WorstCaseRiskLab');
  click('Kill Switch: 正常');
  click('切换买卖');
  setSlider('新单数量', 2);
  assert.match(text(), /AllowReduceOnly/);
});

test('WorstCaseRiskLab: stale market data must always block, even when Kill Switch is armed and order is reduce-only', () => {
  mount('labs/WorstCaseRiskLab');
  click('行情: 新鲜');
  click('Kill Switch: 正常');
  click('切换买卖');
  setSlider('新单数量', 2);
  assert.match(text(), /StaleMarketData/);
  assert.doesNotMatch(text(), /AllowReduceOnly/);
});

test('WorstCaseRiskLab: Kill Switch + stale book + risk-increasing buy returns TradingDisabled (matches code/src/risk.rs)', () => {
  mount('labs/WorstCaseRiskLab');
  click('行情: 新鲜');
  click('Kill Switch: 正常');
  assert.match(text(), /TradingDisabled/);
  assert.doesNotMatch(text(), /StaleMarketData/);
});

test('WorstCaseRiskLab reset button restores defaults so step 3 AllowReduceOnly always reproduces', () => {
  mount('labs/WorstCaseRiskLab');
  setSlider('在途卖单', 5); // raise activeSell to 5
  click('重置默认');
  click('Kill Switch: 正常');
  click('切换买卖');
  setSlider('新单数量', 2);
  assert.match(text(), /AllowReduceOnly/);
});

test('WorstCaseRiskLab reset alone must not complete', () => {
  mount('labs/WorstCaseRiskLab');
  click('重置默认');
  assert.deepEqual(progress.loadProgress().completedLabs, []);
  setSlider('当前持仓', 5);
  assert.deepEqual(progress.loadProgress().completedLabs, ['lab-worst-case-risk']);
});

test('WorstCaseRiskLab: existing exposure breaches forbid opening the opposite side, not strict reductions', () => {
  freshMount('labs/WorstCaseRiskLab');
  setSlider('当前持仓', 0);
  setSlider('在途买单', 8);
  setSlider('未知买单', 7);
  click('切换买卖');
  assert.match(text(), /已有敞口超限.*拒绝下单.*ExistingExposure/);
  setSlider('当前持仓', 4);
  assert.match(text(), /已有敞口超限.*仅放行严格减仓/);
});
