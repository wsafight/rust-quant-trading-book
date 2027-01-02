import assert from 'node:assert/strict';
import { test } from 'node:test';
import { click, document, freshMount, load, mount, progress, setInput, text, window } from './ui-harness.mjs';

test('ExerciseQuiz: accepts equivalent Rust idioms & returns null on Chinese fullwidth punctuation', () => {
  const { grade } = load('src/components/ui/ExerciseQuiz');
  const { EXERCISES: items } = load('src/data/exercises');
  assert.equal(grade(items.R16, 'xs.len().saturating_sub(n)'), true);
  assert.equal(grade(items.R16, '(xs.len() - n)'), true);
  assert.equal(grade(items.R11, 'is_finite'), true);
  assert.equal(grade(items.R11, 'is_finite()'), true);
  assert.equal(grade(items.R08, '？'), null);
});

test('ExerciseQuiz warns without penalty on fullwidth ASCII operators and accepts consistent Rust method forms', () => {
  const { grade } = load('src/components/ui/ExerciseQuiz');
  const { EXERCISES: items } = load('src/data/exercises');
  for (const fw of ['＞', '－', '｜', '．']) {
    assert.equal(grade(items.R01, fw), null);
  }
  assert.equal(grade(items.R11, '.is_finite'), true);
  assert.equal(grade(items.R10, 'async move'), true);
  assert.equal(grade(items.R16, '(xs.len().saturating_sub(n))'), true);
});

test('shuffled quizzes retain scores, lock until retry and link mistakes under a subpath', () => {
  mount('ui/ReviewDesk', { base: '/book/' });
  const first = document.querySelector('#quiz-stage-00A');
  click('必须等别人买', first);
  click('可能立即成交', first);
  assert.match(text(), /首答正确 0 · 最近正确 0/);
  click('重新作答', first);
  click('可能立即成交', first);
  assert.match(text(), /首答正确 0 · 最近正确 1/);
  setInput(0, 'mistakes', 'select');
  assert.match(text(), /已订正/);
  assert.match(document.querySelector('a').href, /\/book\/lessons\/00a-exchange-market-basics\/#quiz-00A$/);
  for (const option of [...document.querySelector('select').options].slice(1)) {
    setInput(0, option.value, 'select');
    assert.ok(document.querySelectorAll('[id^="quiz-stage-"]').length);
  }
});

test('calculation and Rust repairs reject malformed input and keep first vs latest scores', () => {
  const { grade } = load('src/components/ui/ExerciseQuiz');
  const { EXERCISES: items } = load('src/data/exercises');
  for (const item of Object.values(items)) {
    for (const s of 'answer' in item ? [String(item.answer)] : item.fixes) assert.equal(grade(item, s), true);
    assert.equal(grade(item, ' '), null);
  }
  for (const bad of ['0x8', '8%', '8e0', 'NaN', 'Infinity']) assert.equal(grade(items['00A'], bad), null);
  assert.equal(grade(items['02'], '−0.15'), true);
  assert.equal(grade(items.R16, 'xs.len()-n'), true);
  assert.equal(grade(items.R10, 'mo ve'), false);
  assert.equal(grade(items.R18, '..=i'), false);
  assert.equal(grade(items.R18, '. .i'), false);
  mount('ui/ReviewDesk', { base: '/book/' });
  const first = document.querySelector('#quiz-practice-00A');
  setInput(0, '8份');
  click('提交答案', first);
  assert.deepEqual(progress.loadProgress().attempts, {});
  setInput(0, 4);
  click('提交答案', first);
  click('重新作答', first);
  setInput(0, 8);
  click('提交答案', first);
  assert.deepEqual(progress.loadProgress().attempts['practice-00A'], { first: false, latest: true });
  setInput(0, 'r0', 'select');
  setInput(0, '&[i64]');
  click('提交答案');
  assert.equal(progress.loadProgress().attempts['practice-R00'].first, true);
  setInput(0, 'mistakes', 'select');
  assert.match(text(), /重做填空或纠错题/);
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
    options: [
      { label: 'A', text: '甲' },
      { label: 'B', text: '乙' },
    ],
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

test('ExerciseQuiz grading tolerances, full-width minus & rejection of full-width code chars', () => {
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
});

test('ReviewDesk shows question-kind badges, dual-track label, and scope note', () => {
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
});

test('storage failure keeps quiz feedback without reporting a successful write', () => {
  const proto = window.Storage.prototype,
    original = proto.setItem;
  try {
    proto.setItem = () => {
      throw Error('quota');
    };
    freshMount('ui/PredictQuiz', {
      quizId: '01',
      question: '?',
      options: [{ label: 'A', text: '选择此项' }],
      correctIndex: 0,
      explanation: '解析',
    });
    click('选择此项');
    assert.match(text(), /本次作答未保存.*解析/);
    freshMount('ui/ExerciseQuiz', { id: 'practice-01', item: { answer: 2, unit: '元', question: '1+1' } });
    setInput(0, 2);
    click('提交答案');
    assert.match(text(), /本次作答未保存/);
    assert.deepEqual(progress.loadProgress().attempts, {});
  } finally {
    proto.setItem = original;
  }
});
