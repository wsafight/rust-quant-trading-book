import { execFileSync, spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ts from 'typescript';

// Replace Vite's raw asset import only; compare all 24 rows without rounding NAV.
const source = fs.readFileSync('src/lib/trend.ts', 'utf8').replace(
  /import sample from '.*trend\.csv\?raw';/,
  () => `const sample = ${JSON.stringify(fs.readFileSync('code/fixtures/trend.csv', 'utf8'))};`,
);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { study } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const args = ['run', '--quiet', '--locked', '--manifest-path', 'code/Cargo.toml', '--example', 'trend_report'];
const log = execFileSync('cargo', args, { encoding: 'utf8' });
let position = 0;
const rows = study().log;
const expected = rows.map(row => {
  position += row.change;
  return { day: row.day, close: row.close, long: position === 1, fee: Math.round(row.fee * 10000), equity: Math.round(row.equity * 10000) };
});
const marks = log.trim().split('\n').map(line => JSON.parse(line));
assert.deepEqual(marks, expected);
assert.equal(marks.length, 24);
for (const [i, mark] of marks.entries()) {
  const cash = mark.equity - Number(mark.long) * mark.close * 10000;
  assert.equal(cash, Math.round(rows[i].cash * 10000), `cash mismatch D${mark.day}`);
}
const verify = input => spawnSync('cargo', [...args, '--', '--verify'], { input, encoding: 'utf8' });
assert.equal(verify(log).status, 0);
const incomplete = verify(log.trim().split('\n').slice(0, -1).join('\n'));
assert.equal(incomplete.status, 1);
assert.match(incomplete.stderr, /incomplete replay log/);
const changed = verify(log.replace('"close":100', '"close":101'));
assert.equal(changed.status, 1);
assert.match(changed.stderr, /replay mismatch on day 1/);
const trailing = verify(`${log.trim()}\n{"day":25,"close":99,"long":false,"fee":0,"equity":9763830}\n`);
assert.equal(trailing.status, 1);
assert.match(trailing.stderr, /trailing log records/);
assert.match(verify(log.replace('{', '{"cash":-1000000,')).stderr, /unknown field/);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quant-study-'));
try {
  const csv = path.join(dir, 'input.csv');
  const meta = path.join(dir, 'run.json');
  const run = (...flags) => spawnSync('cargo', [...args, '--', '--file', csv, ...flags], { encoding:'utf8' });
  const sample = fs.readFileSync('code/fixtures/trend.csv', 'utf8');
  fs.writeFileSync(csv, sample);
  assert.equal(run('--baseline', '--manifest', meta).stdout, log);
  const manifest = JSON.parse(fs.readFileSync(meta, 'utf8'));
  assert.deepEqual([manifest.rows, manifest.split_day, manifest.cost_bps, manifest.lag_days], [24, 12, 10, 1]);
  assert.equal(run('--manifest', meta).status, 1);
  fs.writeFileSync(csv, sample.trim().split('\n').slice(0, -1).join('\n'));
  assert.equal(run().status, 0);
  assert.match(run('--baseline').stderr, /expected complete/);
  fs.writeFileSync(csv, sample.replace('1,100', '1,101'));
  assert.match(run('--baseline').stderr, /expected complete/);
} finally {
  fs.rmSync(dir, { recursive:true, force:true });
}
console.log(`Rust and TS agree on ${expected.length} daily records including implied cash; strict archive checks passed.`);
