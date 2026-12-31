import { execFileSync, spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
const expected = study().log.map(row => {
  position += row.change;
  return { day: row.day, close: row.close, long: position === 1, fee: Math.round(row.fee * 10000), equity: Math.round(row.equity * 10000) };
});
assert.deepEqual(log.trim().split('\n').map(line => JSON.parse(line)), expected);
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
console.log(`Rust and browser agree on ${expected.length} daily records; truncated, altered, and trailing logs rejected.`);
