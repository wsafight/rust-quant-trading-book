import { readFileSync, readdirSync } from 'node:fs';

// Advisory, never a publishing gate. Audit only links in the published artifact.
const urls = new Set();
const sourceRoot = 'https://github.com/wsafight/rust-quant-trading-book/blob/main/';
for (const file of readdirSync('dist', { recursive: true }).filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(`dist/${file}`, 'utf8');
  for (const [, raw] of html.matchAll(/<a\b[^>]*\shref="(https?:\/\/[^" ]+)"/gi)) {
    const url = new URL(raw.replaceAll('&amp;', '&'));
    url.hash = '';
    urls.add(url.href);
  }
}
if (!urls.size) throw Error('No external references found. Build the site first.');
// Repository links are verified against this checkout by check:site, not against
// an older main branch. Avoid requesting the same repository dozens of times.
const external = [...urls].filter((url) => !url.startsWith(sourceRoot));
const pending = external.values();
let metadataOnly = 0;
async function probe(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  await response.body?.cancel();
  return response.status;
}

const review = [];
async function worker() {
  for (const url of pending) {
    try {
      if (url.startsWith('https://doi.org/')) {
        // Journal sites commonly block automation. Check the DOI registration
        // rather than treating a blocked publisher landing page as a dead link.
        const doi = new URL(url).pathname.slice(1);
        const response = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, {
          signal: AbortSignal.timeout(10000),
        });
        if (response.ok) {
          const record = (await response.json()).message;
          if (record?.DOI?.toLowerCase() === doi.toLowerCase() && record.title?.[0]) {
            metadataOnly++;
            continue;
          }
        } else await response.body?.cancel();
      }
      const status = await probe(url);
      if (status !== 200) review.push(`${status} ${url}`);
    } catch (error) {
      review.push(`${error.cause?.code || error.name} ${url}`);
    }
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
console.log(
  `${external.length} external references (${metadataOnly} checked via Crossref metadata); ${review.length} require review (timeouts and access restrictions are not proof of a broken link).`,
);
for (const item of review.sort()) console.log(`Review: ${item}`);
if (review.length) process.exitCode = 1;
