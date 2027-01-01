import assert from 'node:assert/strict';
import { test } from 'node:test';
import { click, document, load, mount, progress, setInput, text } from './ui-harness.mjs';

function answer(value) {
  setInput(0, value);
  click('核对答案');
}
const report = () => decodeURIComponent(document.querySelector('a[download]').href);

test('audit rejects conflicting fills, closes only the old position and binds approval to the mark', () => {
  const rows = load('src/components/projects/Ledger').audit(100);
  assert.deepEqual(
    rows.map((r) => r.equity),
    [99998, 99976, 100033, 100033, 100033, 100047],
  );
  assert.ok(rows.every((r) => r.gap === 0));
  assert.equal(rows[5].qty, -3);
  mount('projects/Ledger');
  for (let i = 0; i < 6; i++) click('接收');
  answer('');
  answer(2);
  assert.match(text(), /0\/3/);
  answer(4);
  answer(50);
  answer(47);
  assert.deepEqual(progress.loadProgress().completedProjects, ['ledger']);
  assert.match(report(), /冲突隔离/);
  setInput(0, 106, 'select');
  assert.equal(document.querySelector('a[download]'), null);
  assert.match(text(), /100029/);
});

test('recovery cannot skip checks, reuse stale permission or re-book a fill', () => {
  mount('projects/Recovery');
  const recover = () =>
    ['模拟重启', '查询撤单', '补记', '核对余额', '拉取快照', '解除急停', '探测'].forEach((a) => click(a));
  click('注入');
  click('解除急停');
  click('探测');
  assert.match(text(), /拒单：故障锁定/);
  recover();
  answer(6);
  answer(200);
  answer(1);
  assert.match(report(), /F2：买 2/);
  click('查询撤单终态');
  assert.match(text(), /验收与交付 · 0\/3/);
  assert.equal(document.querySelector('a[download]'), null);
  assert.ok(progress.loadProgress().completedProjects.includes('recovery'));
  click('注入');
  recover();
  assert.match(text(), /缺少锁定期间/);
  assert.match(text(), /F2 已入账/);
  assert.equal(document.querySelector('a[download]'), null);
});

test('study freezes before reveal, respects extra delay and separates longer scenarios', () => {
  const { study, paths } = load('src/lib/trend');
  assert.throws(() => study(2, 5, 10, 0));
  assert.equal(study(2, 5, 10, 2).fills[0].day, 7);
  for (const scenario of Object.keys(paths).slice(1)) {
    const run = study(1, 8, 50, 3, scenario);
    assert.equal(run.log.length, 60);
    assert.equal(run.split, run.log[29].equity);
  }
  mount('projects/Trend');
  assert.doesNotMatch(text(), /976\.383/);
  click('冻结并揭晓');
  answer(6);
  answer(977);
  answer('-18.408');
  assert.match(report(), /24\|99\|0\|0\|976.383/);
  click('返回探索');
  assert.equal(document.querySelector('a[download]'), null);
});

test('index enhancement reconciles attribution, drift and compounding across tilts', () => {
  const { enhance } = load('src/lib/factors');
  for (const v of [0, 50, 60, 100])
    for (const w of [1, 3, 10]) {
      const { periods } = enhance(v, w, 10);
      for (const p of periods) {
        assert.ok(Math.abs((p.gross - p.benchmark) * 100 - p.cost - p.active) < 1e-9);
        assert.ok(Math.abs(p.rows.reduce((s, r) => s + r.weight, 0) - 1) < 1e-9);
        assert.ok(p.rows.every((r) => r.weight >= 0));
      }
      assert.ok(Math.abs(periods[0].cost - (4 * w) / 10) < 1e-9);
    }
  const { periods } = enhance(60, 3, 10);
  assert.deepEqual(
    periods[0].rows.slice(0, 2).map((r) => r.name),
    ['H', 'D'],
  );
  assert.deepEqual(
    periods[0].rows.slice(-2).map((r) => r.name),
    ['I', 'E'],
  );
  mount('projects/Factors');
  answer(26);
  answer(-8);
  answer(28.8);
  assert.match(report(), /复利/);
});

test('ETF grid obeys caps and funds both trade legs and fees without borrowing', () => {
  const { optimize, volatility, rebalance, shocks } = load('src/lib/etf');
  assert.deepEqual(optimize(0.15, 60), [15, 60, 25]);
  for (const cap of [40, 50, 60, 75, 100])
    for (const rho of [-0.2, 0, 0.15, 0.6, 0.95]) {
      const w = optimize(rho, cap);
      assert.equal(
        w.reduce((a, b) => a + b),
        100,
      );
      assert.ok(w.every((n) => n >= 0 && n <= cap));
      assert.ok(volatility(w, rho) <= volatility([40, 40, 20], rho));
      for (const shock of Object.keys(shocks)) {
        const run = rebalance(w, 0, 50, shock);
        assert.ok(Math.abs(run.trades.reduce((a, b) => a + b) + run.fee) < 1e-8);
        assert.ok(Math.abs(run.trades.map(Math.abs).reduce((a, b) => a + b) * 0.005 - run.fee) < 1e-8);
        assert.ok(run.end > 0);
      }
    }
  assert.equal(rebalance([40, 40, 20], 5, 10, '股债同跌').fee, 0);
  mount('projects/Etf');
  click('采用固定');
  answer(60);
  answer(108200);
  answer(97155);
  assert.match(report(), /97155.12/);
  setInput(4, '流动性冲击', 'select');
  assert.equal(document.querySelector('a[download]'), null);
});

test('fees reconcile to actual ETF orders even at the commission boundary', () => {
  const { rebalance } = load('src/lib/etf');
  for (const weights of [
    [99, 1, 0],
    [1, 98, 1],
    [25, 35, 40],
    [0, 0, 100],
  ]) {
    for (const bps of [0, 50, 9900, 9999, 10000]) {
      const r = rebalance(weights, 0, bps, '股债同跌');
      const fee = (r.trades.reduce((s, n) => s + Math.abs(n), 0) * bps) / 10000;
      assert.ok(Math.abs(r.fee - fee) < 1e-8 && r.net > 0);
    }
  }
});

test('ledger project and Rust consume the same six execution facts and expected equities', () => {
  const receipts = load('code/fixtures/ledger.json');
  const { audit } = load('src/components/projects/Ledger');
  assert.deepEqual(
    audit(100).map((row) => row.equity),
    receipts.map((row) => row.equityAt100),
  );
});
