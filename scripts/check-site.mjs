import { readFileSync, readdirSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import assert from 'node:assert/strict';

// Inspect the rendered pages as deployed, including generated TOC and quiz anchors.
const base = (process.env.SITE_BASE || '').replace(/\/$/, '');
const pages = new Map();
const links = [];
for (const file of readdirSync('dist', { recursive: true }).filter(file => file.endsWith('.html'))) {
  const pathname = `${base}/${file.replace(/index\.html$/, '')}`;
  const { window } = new JSDOM(readFileSync(`dist/${file}`, 'utf8'), { url: `https://example.test${pathname}` });
  const { document } = window;
  const ids = new Set([...document.querySelectorAll('[id]')].map(el => el.id));
  pages.set(pathname.replace(/\/$/, ''), ids);
  if (/^(lessons|rust)\/.+\/index\.html$/.test(file)) {
    assert.equal(document.querySelectorAll('[id^="quiz-"]').length, 1, file);
    assert.ok(document.querySelector('details a[href^="https://"]'), file);
  }
  for (const element of document.querySelectorAll('a[href]')) {
    const link = new URL(element.href);
    if (link.origin === 'https://example.test') links.push([file, link]);
  }
  window.close();
}
assert.ok(pages.has(`${base}/review`), 'Missing review route');
for (const [file, link] of links) {
  const ids = pages.get(link.pathname.replace(/\/$/, ''));
  assert.ok(ids, `Broken route from ${file} to ${link.pathname}`);
  if (link.hash) assert.ok(ids.has(decodeURIComponent(link.hash.slice(1))), `Missing anchor from ${file}: ${link}`);
}
console.log(`Verified ${links.length} links on ${pages.size} pages under ${base || '/'}.`);
