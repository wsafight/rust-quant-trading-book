import assert from 'node:assert/strict';
import test from 'node:test';
import { aggregateCandles, computeOhlcv } from '../src/lib/candles.ts';
import { INITIAL_ORDER, reduceOrder } from '../src/lib/oms.ts';
import { labIds, codeCards } from '../scripts/content-ids.mjs';

test('OHLCV is invariant to intermediate grouping, but not a record of intrabar order', () => {
  const ticks = [100, 95, 105, 103].map((price, i) => ({ price, volume: i + 1 }));
  const expected = computeOhlcv(ticks);
  const grouped = aggregateCandles([computeOhlcv(ticks.slice(0, 2)), computeOhlcv(ticks.slice(2))]);
  assert.deepEqual({ ...grouped, label: expected.label }, expected);
  assert.deepEqual(computeOhlcv([ticks[0], ticks[2], ticks[1], ticks[3]]), expected);
  assert.equal(grouped.volume, 10);
  assert.throws(() => computeOhlcv([]));
  assert.throws(() => aggregateCandles([]));
});

test('OMS reducer keeps its input intact on conflicts, duplicates and invalid fills', () => {
  const fill = { type: 'Fill', key: '__proto__', qty: 4 };
  const { next } = reduceOrder(INITIAL_ORDER, fill);
  assert.equal(next.filledQty, 4);
  assert.equal(reduceOrder(next, fill).dedup, true);
  for (const qty of [0, -1, 1.5, NaN, 3, 11]) assert.equal(reduceOrder(next, { ...fill, qty }).ok, false);
  assert.equal(reduceOrder(next, { ...fill, key: 'B', qty: 7 }).ok, false);
  assert.equal(next.filledQty, 4);
  assert.equal(INITIAL_ORDER.filledQty, 0);
});

test('only literal completion calls and actual annotation IDs enter the progress index', () => {
  assert.deepEqual([...labIds(`// markLabComplete('ignored')\nmarkLabComplete('real')`)], ['real']);
  assert.throws(() => labIds('markLabComplete(variable)'));
  assert.deepEqual([...labIds(`useLabCompletion('hook')`)], ['hook']);
  assert.throws(() => labIds('useLabCompletion(dynamic)'));
  const [card] = codeCards(
    '<AnnotatedCode code={`id: "not-an-annotation"`} annotations={[{id:"r01-ok"}]}\n/>',
  );
  assert.deepEqual(card.annotations, [{ id: 'r01-ok' }]);
});

test('chart scales invert, keep flat series finite, and leave empty paths empty', async () => {
  const { linearScale, linePath } = await import('../src/lib/chart.ts');
  const y = linearScale(2, 4, 80, 10);
  assert.equal(linearScale(1, 1, 0, 100)(1), 50);
  assert.equal(linearScale(1, 1, 80, 0, 2)(1), 80);
  assert.equal(linePath([], () => [0, 0]), '');
  assert.equal(linePath([2, 3, 4], (v, i) => [i, y(v)]), 'M 0.0 80.0 L 1.0 45.0 L 2.0 10.0');
});
