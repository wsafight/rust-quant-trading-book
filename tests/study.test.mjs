import assert from 'node:assert/strict';
import { test } from 'node:test';
import { click, document, freshMount, load, mount, progress, setInput, text } from './ui-harness.mjs';

test('graduation report and dated CSV agree with independent reference numbers', () => {
  const { study, parseCloses } = load('src/lib/trend.ts');
  for (const line of ['2,100', '1,0', '1,2,3', '1,1\n1,2'])
    assert.throws(() => parseCloses(`day,close\n${line}`));
  const run = study();
  assert.deepEqual(
    run.fills.map((r) => r.day),
    [6, 10, 14, 17, 21, 23],
  );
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

test('holdout stays masked even on truncation; chart and development replay ignore future closes', () => {
  freshMount('labs/PriceAuditLab');
  click('尾部截断');
  assert.match(text(), /23,—/);
  assert.doesNotMatch(text(), /20,104|21,102|22,98|23,96/);
  freshMount('labs/ValidationLab');
  const svg = document.querySelector('svg').outerHTML;
  const { closes } = load('src/lib/trend.ts');
  const tail = closes.slice(12);
  try {
    closes.fill(99999, 12);
    freshMount('labs/ValidationLab');
    assert.equal(document.querySelector('svg').outerHTML, svg);
  } finally {
    closes.splice(12, 12, ...tail);
  }
  freshMount('labs/ValidationLab');
  click('按登记的');
  freshMount('projects/Trend');
  assert.match(text(), /本路径样本外已揭晓 1 次/);
  click('冻结并揭晓');
  assert.match(text(), /仅作探索记录/);
  freshMount('labs/ValidationLab');
  assert.match(text(), /已揭晓 2 次.*再测仅作探索/);
  progress.resetProgress();
  freshMount('labs/ValidationLab');
  assert.match(text(), /已揭晓 0 次/);
});

test('study audit detects first broken day and rechecks every available path and setting', () => {
  const { paths, study } = load('src/lib/trend.ts');
  const { auditStudy, literalNote, verdict } = load('src/lib/studyAudit.ts');
  let rows = 0;
  for (const [path, prices] of Object.entries(paths))
    for (const fast of [1, 2, 3])
      for (const slow of [4, 5, 6, 8, 12])
        for (const lag of [1, 2, 3])
          for (const bps of [0, 5, 10, 20, 50, 100]) {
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
  assert.match(verdict(0), /未支持/);
  assert.match(verdict(1), /超过/);
  const note = '手数 < 1 或 价格 > 110\n<script>0</script>\n```';
  assert.equal(literalNote(note).replace(/^    /gm, ''), note);
  freshMount('labs/StudyReportLab');
  setInput(0, note, 'textarea');
  assert.ok(decodeURIComponent(document.querySelector('a[download]').href).includes(literalNote(note)));
});
