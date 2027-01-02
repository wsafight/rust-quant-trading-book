import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, mount, setInput, text } from './ui-harness.mjs';

test('Etf project includes Inverse-Volatility Risk Parity plan', () => {
  mount('projects/Etf');
  assert.match(text(), /逆波动率风险平价/);
});

test('Etf project applies water-filling proportional inverse-vol weights under cap=40% -> [26, 40, 34]', () => {
  mount('projects/Etf');
  setInput(1, 40, 'select');
  assert.match(text(), /逆波动率风险平价264034/);
});

test('trend.ts rejects leading-zero prices (matching Rust trend.rs) and etf.ts guards non-PSD correlation', () => {
  const { parseCloses } = load('src/lib/trend.ts');
  assert.throws(() => parseCloses('day,close\n1,0100'));
  const { volatility } = load('src/lib/etf.ts');
  assert.throws(() => volatility([40, 40, 20], -0.6));
});

test('etf/factors reject malformed direct calls', () => {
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

test('ETF weight sum enforcement, riskContributions, and cap truncation warning', () => {
  const etf = load('src/lib/etf');
  assert.throws(() => etf.volatility([50, 50, 50], 0.15));
  assert.throws(() => etf.rebalance([30, 30, 30], 1, 10, '股债同跌'));
  const rc = etf.riskContributions([26, 40, 34], 0.15);
  assert.ok(Math.abs(rc.reduce((a, b) => a + b, 0) - 100) < 1e-6);
  assert.ok(
    Math.max(...rc) - Math.min(...rc) > 10,
    'capped weights should not have equal risk contributions',
  );
  mount('projects/Etf');
  assert.match(text(), /风险贡献/);
  setInput(1, '40', 'select');
  assert.match(text(), /单项上限 40% 截断了低波债券/);
});
