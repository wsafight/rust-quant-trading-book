import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { document, load, mount, progress, setInput, window } from './ui-harness.mjs';

test('labs never auto-complete and remain finite at slider boundaries', () => {
  for (const file of fs.readdirSync('src/components/labs').filter((f) => f.endsWith('.tsx'))) {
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

test('Missing sliders restored in 18F / 19B / 19C labs', () => {
  for (const lab of ['labs/ClassifierThresholdLab', 'labs/RebalanceLab', 'labs/TailStressLab']) {
    mount(lab);
    const ranges = [...document.querySelectorAll('input[type="range"]')];
    assert.ok(ranges.length >= 3, `${lab} should have at least 3 range sliders`);
  }
});

test('curriculum order runs from 01 to the last lesson', () => {
  const { CURRICULUM, getLessonOrder, formatLessonOrder } = load('src/data/curriculum.ts');
  assert.equal(getLessonOrder(CURRICULUM[0].slug), 1);
  assert.equal(formatLessonOrder(CURRICULUM[0].slug), '01');
  assert.equal(getLessonOrder(CURRICULUM[CURRICULUM.length - 1].slug), CURRICULUM.length);
  assert.equal(
    formatLessonOrder(CURRICULUM[CURRICULUM.length - 1].slug),
    String(CURRICULUM.length).padStart(2, '0'),
  );
});
