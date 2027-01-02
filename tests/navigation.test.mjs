import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  act,
  click,
  createElement,
  document,
  load,
  mount,
  progress,
  root,
  setInput,
  text,
  window,
} from './ui-harness.mjs';

test('CommandPalette replays queued opens, lazy-loads indexes, and keeps listbox semantics', async () => {
  window.__quantPaletteQueue = ['glossary'];
  const { default: CommandPalette } = load('src/components/ui/CommandPalette.tsx');
  await act(async () => {
    root.render(createElement(CommandPalette, { baseUrl: '/book/' }));
  });
  const caption = `小白术语词典（0/${load('src/data/glossary').GLOSSARY.length}）`;
  for (let i = 0; i < 10 && !text().includes(caption); i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
  assert.ok(text().includes(caption));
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

test('AnnotatedCode marks concepts explored and exposes explanations', () => {
  mount('ui/AnnotatedCode', {
    title: '示例',
    code: 'let x: i64 = 1;',
    annotations: [
      { id: 'r01-newtype', match: 'i64', label: 'i64', plain: '整数类型', guard: '防止浮点误差' },
    ],
  });
  click('i64');
  assert.deepEqual(progress.loadProgress().exploredRustConcepts, ['r01-newtype']);
  assert.match(text(), /防止浮点误差/);
});

test('CommandPalette ranks exact lessonCode match [11] above sequential lesson #11 [05B], and indexes projects/', async () => {
  window.__quantPaletteQueue = ['search'];
  const { default: CommandPalette } = load('src/components/ui/CommandPalette.tsx');
  await act(async () => {
    root.render(createElement(CommandPalette, { baseUrl: '/book/' }));
  });
  for (let i = 0; i < 10 && !document.querySelector('[role="option"]'); i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
  const input = document.querySelector('input[role="combobox"]');
  setInput(0, '11');
  const firstOption = document.querySelector('[role="option"]');
  assert.ok(firstOption, 'search for 11 must return options');
  assert.match(firstOption.textContent, /代号 \[11\]/);
  assert.equal(input.value, '11');
  setInput(0, '实践项目中心');
  assert.ok(
    [...document.querySelectorAll('[role="option"]')].some(
      (o) => o.getAttribute('href') === '/book/projects/',
    ),
    'CommandPalette must index /projects/',
  );
  window.__quantPaletteQueue = [];
});

test('search indexes once, keeps exact codes ahead of reading order and updates progress independently', () => {
  const { buildSearchIndex, search } = load('src/lib/search');
  const { CURRICULUM: curriculum, formatLessonOrder } = load('src/data/curriculum');
  const { RUST_CURRICULUM: rustCurriculum } = load('src/data/rustCurriculum');
  const index = buildSearchIndex(
    { curriculum, formatLessonOrder, rustCurriculum, glossary: [], projects: [] },
    '/book/',
    true,
  );
  const results = (query) => search(index, query, [], []);
  assert.equal(results('')[0].badge, 'R00');
  assert.equal(results('  r02 ')[0].href, '/book/rust/r02-order-book-sync/');
  assert.match(results('11')[0].subtitle, /代号 \[11\]/);
  assert.equal(results('#11')[0].badge, '11');
  assert.equal(search(index, 'r02', [], ['r02-order-book-sync'])[0].done, true);
  assert.equal(results('r02')[0].done, false);
});
