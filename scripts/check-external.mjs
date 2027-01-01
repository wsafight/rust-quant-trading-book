import { readFileSync, readdirSync } from 'node:fs';

// Advisory, never a publishing gate. Audit only links in the published artifact.
const urls = new Set();
for (const file of readdirSync('dist', { recursive: true }).filter(f => f.endsWith('.html'))) {
  const html = readFileSync(`dist/${file}`, 'utf8');
  for (const [, raw] of html.matchAll(/<a\b[^>]*\shref="(https?:\/\/[^" ]+)"/gi)) {
    const url = new URL(raw.replaceAll('&amp;', '&'));
    url.hash = '';
    urls.add(url.href);
  }
}
if (!urls.size) throw Error('No external references found. Build the site first.');
const pending = urls.values();
const review = [];
async function worker() {
  for (const url of pending) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'follow' });
      await response.body?.cancel();
      if (response.status !== 200) review.push(`${response.status} ${url}`);
    } catch (error) {
      review.push(`${error.cause?.code || error.name} ${url}`);
    }
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
console.log(`${urls.size} references; ${review.length} require review (timeouts and access restrictions are not proof of a broken link).`);
for (const item of review.sort()) console.log(`Review: ${item}`);
if (review.length) process.exitCode = 1;
