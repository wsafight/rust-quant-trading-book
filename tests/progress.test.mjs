import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act, click, document, load, mount, progress, text, window } from './ui-harness.mjs';

test('dashboard counts attempted questions only and targets the actual weak item', () => {
  const { summarize } = load('src/lib/learning');
  progress.recordAnswer('01', false);
  progress.recordAnswer('01', true);
  progress.recordAnswer('practice-01', false);
  progress.markProjectComplete('ledger');
  const { byGroup, pending } = summarize(progress.loadProgress());
  assert.equal(
    byGroup.reduce((s, g) => s + g.total, 0),
    200,
  );
  assert.deepEqual(
    pending.map((t) => t.id),
    ['practice-01'],
  );
  progress.markLabComplete('current');
  progress.markLabComplete('removed');
  mount('ui/Dashboard', { base: '/book/', validLabIds: ['current', 'pending'], termIds: ['tick-size'] });
  const bar = (label) => document.querySelector(`progress[aria-label="${label}"]`);
  assert.equal(bar('交互实验').value, 1);
  assert.equal(bar('交互实验').max, 2);
  assert.equal(bar('测验').value, 2);
  assert.equal(bar('测验').max, 200);
  assert.ok(
    [...document.querySelectorAll('a')].some(
      (a) => a.getAttribute('href') === '/book/review/?group=s1&question=practice-01',
    ),
  );
  assert.match(text(), /已通过/);
  const rows = document.querySelectorAll('tbody tr');
  assert.equal(rows.length, 14);
  assert.match(rows[0].textContent, /——/);
  assert.match(rows[1].textContent, /0%50%/);
  click('仅 Rust');
  assert.match(text(), /最近答错 0 道，首答错误后已订正 0 道/);
  assert.equal(bar('测验').value, 0);
  const rustCount = byGroup.filter((g) => g.id.startsWith('r')).reduce((sum, g) => sum + g.total, 0);
  assert.equal(bar('测验').max, rustCount);
  click('仅交易');
  assert.equal(bar('测验').value, 2);
  assert.equal(bar('测验').max, 200 - rustCount);
  assert.match(text(), /最近答错 1 道，首答错误后已订正 1 道/);
  act(() => progress.resetProgress());
  assert.doesNotMatch(text(), /已通过/);
});

test('backup round-trips every progress field, rejects bad ids and rolls back quota failures', () => {
  const { snapshot, parseBackup } = load('src/lib/backup');
  const ids = { labs: ['lab-order-book'], concepts: ['r02-btreemap'], terms: ['tick-size'] };
  const slug = '01-order-book-impact';
  progress.toggleLessonComplete(slug);
  progress.markProjectComplete('ledger');
  progress.markTermExplored('tick-size');
  progress.markLabComplete(ids.labs[0]);
  progress.toggleRustChapterComplete('r02-order-book-sync');
  progress.markRustConceptExplored(ids.concepts[0]);
  progress.recordAnswer('practice-R18', false);
  progress.recordAnswer('practice-R18', true);
  progress.recordLastVisited('lesson', slug);
  progress.recordLastVisited('rust', 'r02-order-book-sync');
  const data = snapshot(ids);
  const read = (raw) => parseBackup(raw, ids);
  const decoded = read(JSON.stringify(data));
  for (const mutate of [
    (b) => b.version++,
    (b) => b.progress.completedProjects.push('unknown'),
    (b) => b.progress.completedLessons.push(slug),
    (b) => (b.progress.exploredRustConcepts = [null]),
    (b) => (b.progress.completedLabs = ['invalid']),
    (b) => delete b.progress.exploredTerms,
    (b) => (b.progress.exploredTerms = ['unknown']),
    (b) => (b.progress.attempts['99'] = { first: true, latest: true }),
    (b) => (b.progress.attempts['practice-R18'].latest = 1),
    (b) => (b.lastVisited.rustSlug = '../bad'),
    (b) => (b.progress.attempts = []),
    (b) => (b.progress.completedLessons = 'bad'),
    (b) => (b.extra = 'x'.repeat(262144)),
  ]) {
    const copy = structuredClone(data);
    mutate(copy);
    assert.throws(() => read(JSON.stringify(copy)));
  }
  assert.throws(() => read('{'));
  assert.deepEqual(snapshot(ids), data);
  progress.resetProgress();
  progress.recordLastVisited('rust', 'r00-getting-started');
  const old = snapshot(ids);
  const proto = window.Storage.prototype,
    original = proto.setItem;
  try {
    proto.setItem = function (key, value) {
      if (key === 'quant-interactive-progress-v1') throw Error('quota');
      original.call(this, key, value);
    };
    assert.equal(progress.restoreProgress(decoded.progress, decoded.lastVisited), false);
    assert.deepEqual(snapshot(ids), old);
  } finally {
    proto.setItem = original;
  }
  assert.equal(progress.restoreProgress(decoded.progress, decoded.lastVisited), true);
  assert.deepEqual(snapshot(ids), data);
});

test('export does not silently replace unreadable storage with an empty backup', () => {
  const { snapshot } = load('src/lib/backup');
  const { ids } = load('src/data/generated/practiceIds');
  const key = 'quant-interactive-progress-v1';
  window.localStorage.setItem(key, '{bad');
  assert.throws(() => snapshot(ids));
  assert.deepEqual(progress.loadProgress().completedLabs, []);
  window.localStorage.setItem(key, JSON.stringify({ completedLabs: ['lab-order-book'] }));
  assert.deepEqual(snapshot(ids).progress.completedProjects, []);
  assert.deepEqual(snapshot(ids).progress.completedLabs, ['lab-order-book']);
  const proto = window.Storage.prototype,
    original = proto.getItem;
  try {
    proto.getItem = () => {
      throw Error('denied');
    };
    assert.throws(() => snapshot(ids), /denied/);
  } finally {
    proto.getItem = original;
  }
});

test('backup export sanitizes legacy local fields and unknown ids', () => {
  const { snapshot, parseBackup } = load('src/lib/backup');
  const ids = { labs: ['lab-order-book'], concepts: ['r02-btreemap'], terms: ['tick-size'] };
  window.localStorage.setItem(
    'quant-interactive-progress-v1',
    JSON.stringify({
      completedLabs: ['lab-order-book', 'legacy-lab'],
      exploredRustConcepts: ['r02-btreemap', 'legacy-concept'],
      completedLessons: ['01-order-book-impact', 'legacy-lesson'],
      completedProjects: ['ledger', 'legacy-project'],
      exploredTerms: ['tick-size', 'legacy-term'],
      attempts: {
        '01': { first: true, latest: true },
        99: { first: true, latest: true },
        'practice-R18': { first: false, latest: true, extra: 1 },
      },
      extraField: 'legacy',
    }),
  );
  window.localStorage.setItem(
    'quant-last-visited-v1',
    JSON.stringify({
      lessonSlug: '01-order-book-impact',
      rustSlug: '../bad',
      extra: true,
    }),
  );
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
  const ids = { labs: ['lab-order-book'], concepts: ['r02-btreemap'], terms: ['tick-size'] };
  window.localStorage.setItem(
    'quant-interactive-progress-v1',
    JSON.stringify({
      completedLabs: ['lab-order-book', 'legacy-lab'],
      extra: 1,
    }),
  );
  mount('ui/ProgressBackup', { ids });
  let downloaded = null;
  const proto = window.HTMLAnchorElement.prototype;
  const originalClick = proto.click;
  proto.click = function () {
    downloaded = this.href;
  };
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
