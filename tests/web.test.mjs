import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import { JSDOM } from 'jsdom';

async function loadModule(file) {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('Rust context respects deployment bases and complete route segments', async () => {
  const { isRustPath } = await loadModule('src/lib/route.ts');
  for (const base of ['/', '/rust-quant-trading-book/', '/rust-quant-trading-book']) {
    const prefix = base.endsWith('/') ? base : `${base}/`;
    for (const route of ['', 'lessons/01-order-book-impact', 'rusty', 'rust-other/chapter']) {
      assert.equal(isRustPath(`${prefix}${route}`, base), false);
    }
    for (const route of ['rust', 'rust/', 'rust/r01-domain-modeling']) {
      assert.equal(isRustPath(`${prefix}${route}`, base), true);
    }
  }
  assert.equal(isRustPath('/outside/rust', '/rust-quant-trading-book/'), false);
});

test('Modal contains keyboard focus, isolates the background, and restores state', async () => {
  const dom = new JSDOM('<body style="overflow: auto"><main><button id="trigger">Open</button></main><aside inert></aside><section><div id="dialog"><button id="first">First</button><button disabled>Disabled</button><button id="last">Last</button></div><button id="sibling">Outside</button></section></body>');
  const previous = new Map();
  for (const key of ['window', 'document', 'HTMLElement', 'Node', 'CustomEvent']) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true });
  }
  dom.window.HTMLElement.prototype.getClientRects = function () { return [this.getBoundingClientRect()]; };
  const background = document.querySelector('main');
  const existingInert = document.querySelector('aside');
  existingInert.inert = true;
  const trigger = document.getElementById('trigger');
  const first = document.getElementById('first');
  const last = document.getElementById('last');
  const dialog = document.getElementById('dialog');
  try {
    const { activateModal } = await loadModule('src/lib/modal.ts');
    trigger.focus();
    const release = activateModal(dialog, first);
    assert.equal(document.activeElement, first);
    assert.equal(background.inert, true);
    assert.equal(document.getElementById('sibling').inert, true);
    assert.equal(document.body.style.overflow, 'hidden');
    last.focus();
    last.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    assert.equal(document.activeElement, first);
    first.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    assert.equal(document.activeElement, last);
    trigger.focus();
    assert.equal(document.activeElement, first);
    release();
    assert.equal(document.activeElement, trigger);
    assert.equal(background.inert, undefined);
    assert.equal(existingInert.inert, true);
    assert.equal(document.body.style.overflow, 'auto');
    assert.equal(dialog.hasAttribute('tabindex'), false);

    const empty = document.createElement('div');
    document.body.append(empty);
    const releaseEmpty = activateModal(empty);
    assert.equal(document.activeElement, empty);
    empty.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    assert.equal(document.activeElement, empty);
    releaseEmpty();

    const secondDialog = document.createElement('div');
    const secondButton = document.createElement('button');
    secondDialog.append(secondButton);
    document.body.append(secondDialog);
    trigger.focus();
    const releaseFirst = activateModal(dialog, first);
    const releaseSecond = activateModal(secondDialog, secondButton);
    releaseFirst();
    assert.equal(document.activeElement, secondButton);
    assert.equal(background.inert, true);
    assert.equal(dialog.parentElement.inert, true);
    assert.equal(document.body.style.overflow, 'hidden');
    releaseSecond();
    assert.equal(document.activeElement, trigger);
    assert.equal(background.inert, undefined);
    assert.equal(existingInert.inert, true);
    assert.equal(document.body.style.overflow, 'auto');
  } finally {
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});

test('Progress persistence handles toggles, deduplication, reset, and malformed storage', async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://example.test/' });
  const previous = new Map();
  for (const key of ['window', 'CustomEvent']) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true });
  }

  try {
    const progress = await loadModule('src/lib/progress.ts');
    let eventCount = 0;
    dom.window.addEventListener(progress.PROGRESS_EVENT, () => {
      eventCount += 1;
    });

    assert.deepEqual(progress.loadProgress(), {
      completedLessons: [],
      completedLabs: [],
      completedProjects: [],
      exploredTerms: [],
      completedRustChapters: [],
      exploredRustConcepts: [],
      attempts: {},
    });

    dom.window.localStorage.setItem('quant-interactive-progress-v1', '{not valid json');
    assert.deepEqual(progress.loadProgress().completedLessons, []);

    dom.window.localStorage.setItem(
      'quant-interactive-progress-v1',
      JSON.stringify({ completedLessons: ['01-order-book-impact'], completedLabs: 'bad' }),
    );
    const partial = progress.loadProgress();
    assert.deepEqual(partial.completedLessons, ['01-order-book-impact']);
    assert.deepEqual(partial.completedLabs, []);

    progress.toggleLessonComplete('01-order-book-impact');
    assert.deepEqual(progress.loadProgress().completedLessons, []);
    progress.toggleLessonComplete('02-adverse-selection-markout');
    assert.deepEqual(progress.loadProgress().completedLessons, ['02-adverse-selection-markout']);

    progress.toggleRustChapterComplete('r01-domain-modeling');
    assert.deepEqual(progress.loadProgress().completedRustChapters, ['r01-domain-modeling']);

    progress.markLabComplete('lab-order-book');
    progress.markLabComplete('lab-order-book');
    assert.deepEqual(progress.loadProgress().completedLabs, ['lab-order-book']);

    progress.markTermExplored('order-book');
    progress.markTermExplored('order-book');
    assert.deepEqual(progress.loadProgress().exploredTerms, ['order-book']);

    progress.markRustConceptExplored('btreemap');
    progress.markRustConceptExplored('btreemap');
    assert.deepEqual(progress.loadProgress().exploredRustConcepts, ['btreemap']);

    assert.equal(eventCount, 6);
    progress.recordAnswer('01', false);
    assert.equal(eventCount, 7);
    assert.deepEqual(progress.loadProgress().attempts['01'], { first: false, latest: false });
    progress.recordAnswer('01', true);
    assert.equal(eventCount, 8);
    assert.deepEqual(progress.loadProgress().attempts['01'], { first: false, latest: true });

    assert.deepEqual(progress.loadLastVisited(), {});
    progress.recordLastVisited('lesson', '00d-candlestick-kline-basics');
    progress.recordLastVisited('rust', 'r05-matching-simulator');
    assert.deepEqual(progress.loadLastVisited(), {
      lessonSlug: '00d-candlestick-kline-basics',
      rustSlug: 'r05-matching-simulator',
    });

    dom.window.localStorage.setItem('quant-last-visited-v1', '{broken json');
    assert.deepEqual(progress.loadLastVisited(), {});
    progress.recordLastVisited('lesson', '00e-market-rules-trading-friction');

    progress.resetProgress();
    assert.deepEqual(progress.loadProgress(), {
      completedLessons: [],
      completedLabs: [],
      completedProjects: [],
      exploredTerms: [],
      completedRustChapters: [],
      exploredRustConcepts: [],
      attempts: {},
    });
    assert.deepEqual(progress.loadLastVisited(), {});
    assert.equal(eventCount, 9);
  } finally {
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});

test('Code tokenizer respects identifier boundaries and longest-match priority', async () => {
  const { tokenizeLine } = await loadModule('src/lib/codeTokens.ts');
  const annotations = [
    { id: 'i64', match: 'i64', label: 'i64', plain: '', guard: '' },
    { id: 'ok', match: 'Ok', label: 'Ok', plain: '', guard: '' },
    { id: 'mut', match: 'mut', label: 'mut', plain: '', guard: '' },
    { id: 'mut-self', match: '&mut self', label: '&mut self', plain: '', guard: '' },
  ];

  const segments = tokenizeLine('fn apply(&mut self, my_i64_qty: i64, book: OrderBook) -> Result<(), E> { Ok(()) }', annotations);
  const matched = segments.filter((s) => s.annotation).map((s) => `${s.annotation.id}:${s.text}`);
  assert.deepEqual(matched, ['mut-self:&mut self', 'i64:i64', 'ok:Ok']);
});

test('PredictQuiz option lengths across all MDX chapters stay balanced without length giveaway', () => {
  const dirs = ['src/content/lessons', 'src/content/rust-chapters'];
  let total = 0;
  let strictlyLongest = 0;
  let correctLenSum = 0;
  let distractorLenSum = 0;
  let distractorCount = 0;

  for (const dir of dirs) {
    for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.mdx'))) {
      const content = fs.readFileSync(`${dir}/${name}`, 'utf8');
      const m = content.match(/<PredictQuiz[\s\S]*?\/>/);
      assert.ok(m, `Missing PredictQuiz in ${dir}/${name}`);
      const sf = ts.createSourceFile('q.tsx', `const x = ${m[0]};`, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      let correctIndex = -1;
      let options = [];
      const evalExpr = (node) => {
        if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
        if (ts.isNumericLiteral(node)) return Number(node.text);
        if (ts.isJsxExpression(node) && node.expression) return evalExpr(node.expression);
        if (ts.isArrayLiteralExpression(node)) return node.elements.map(evalExpr);
        if (ts.isObjectLiteralExpression(node)) {
          const obj = {};
          for (const p of node.properties) if (ts.isPropertyAssignment(p)) obj[p.name.getText(sf)] = evalExpr(p.initializer);
          return obj;
        }
        return null;
      };
      const visit = (n) => {
        if (ts.isJsxAttribute(n)) {
          const attrName = n.name.getText(sf);
          const val = n.initializer ? evalExpr(n.initializer) : null;
          if (attrName === 'correctIndex') correctIndex = val;
          if (attrName === 'options') options = val;
        }
        ts.forEachChild(n, visit);
      };
      visit(sf);
      total++;
      const cLen = options[correctIndex].text.length;
      const dLens = options.filter((_, i) => i !== correctIndex).map((o) => o.text.length);
      if (cLen > Math.max(...dLens)) strictlyLongest++;
      correctLenSum += cLen;
      distractorLenSum += dLens.reduce((a, b) => a + b, 0);
      distractorCount += dLens.length;
    }
  }

  const ratio = (correctLenSum / total) / (distractorLenSum / distractorCount);
  assert.ok(strictlyLongest / total <= 0.45, `Too many strictly-longest correct answers: ${strictlyLongest}/${total}`);
  assert.ok(ratio <= 1.2, `Correct-to-distractor length ratio too high: ${ratio.toFixed(2)}x`);
});

test('Review stage exam options stay balanced without length giveaway', async () => {
  const { REVIEW } = await loadModule('src/data/review.ts');
  const entries = Object.entries(REVIEW);
  let strictlyLongest = 0;
  let correctLenSum = 0;
  let distractorLenSum = 0;
  let distractorCount = 0;

  for (const [, [, answer, d1, d2]] of entries) {
    const cLen = answer.length;
    const dLens = [d1.length, d2.length];
    if (cLen > Math.max(...dLens)) strictlyLongest++;
    correctLenSum += cLen;
    distractorLenSum += dLens[0] + dLens[1];
    distractorCount += 2;
  }

  const ratio = (correctLenSum / entries.length) / (distractorLenSum / distractorCount);
  assert.ok(
    strictlyLongest / entries.length <= 0.45,
    `Too many strictly-longest review answers: ${strictlyLongest}/${entries.length}`,
  );
  assert.ok(ratio <= 1.2, `Review correct-to-distractor length ratio too high: ${ratio.toFixed(2)}x`);
});
