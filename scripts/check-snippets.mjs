// Compile the same text readers copy, without writing to src/ or code/tests/.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { codeCards } from './content-ids.mjs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quant-snippets-'));
try {
  const output = execFileSync('cargo', [
    'test', '--no-run', '--locked', '--manifest-path', 'code/Cargo.toml', '--test', 'tokio_examples', '--message-format=json',
  ], { encoding: 'utf8' });
  const flags = [];
  const searchDirs = new Set();
  for (const line of output.trim().split('\n')) {
    const { reason, target, filenames } = JSON.parse(line);
    if (reason !== 'compiler-artifact') continue;
    if (target.name !== 'quant_engine' && (target.kind.includes('lib') || target.kind.includes('proc-macro'))) {
      for (const file of filenames) searchDirs.add(path.dirname(file));
    }
    if (!['serde', 'serde_json', 'tokio'].includes(target.name)) continue;
    const lib = filenames.find((name) => name.endsWith('.rlib'));
    if (lib) flags.push('--extern', `${target.name}=${lib}`);
  }
  for (const depDir of searchDirs) flags.push('-L', `dependency=${depDir}`);
  const source = 'src/content/rust-chapters';
  const modules = fs.readdirSync(source).filter(f => f.endsWith('.mdx')).sort().map(file => {
    const text = fs.readFileSync(path.join(source, file), 'utf8');
    const snippets = [...codeCards(text)].map(card => card.codeStr);
    if (!snippets.length || snippets.length !== (text.match(/<AnnotatedCode\b/g) ?? []).length) {
      throw new Error(`Missing or unrecognized code card: ${file}`);
    }
    const name = file.split('-')[0];
    const cases = `tests/snippets/${name}.rs`;
    if (fs.existsSync(cases)) snippets.push(fs.readFileSync(cases, 'utf8'));
    fs.writeFileSync(path.join(dir, `${name}.rs`), snippets.join('\n'));
    return `mod ${name};`;
  });
  const entry = path.join(dir, 'cards.rs');
  fs.writeFileSync(entry, modules.join('\n'));
  for (const mode of ['yes', 'no']) {
    const bin = path.join(dir, 'cards');
    execFileSync('rustc', ['--edition=2024', '--test', '-Adead_code', '-C', `overflow-checks=${mode}`, ...flags, entry, '-o', bin], { stdio: 'inherit' });
    execFileSync(bin, { stdio: 'inherit' });
  }
  console.log(`${modules.length} Rust chapters checked with overflow checks on and off.`);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
