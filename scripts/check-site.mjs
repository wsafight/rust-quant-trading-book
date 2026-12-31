import { readFileSync, readdirSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import assert from 'node:assert/strict';

// Inspect the rendered pages as deployed, including generated TOC and quiz anchors.
const base = (process.env.SITE_BASE || '').replace(/\/$/, '');
const pages = new Map();
const links = [];
const projects = new Set();
const assetPattern = /\.[a-zA-Z0-9]+$/;
const isAssetPath = (pathname) => assetPattern.test(pathname.split('/').pop() || '');
for (const file of readdirSync('dist', { recursive: true }).filter(file => file.endsWith('.html'))) {
  const pathname = `${base}/${file.replace(/index\.html$/, '')}`;
  const { window } = new JSDOM(readFileSync(`dist/${file}`, 'utf8'), { url: `https://example.test${pathname}` });
  const { document } = window;
  const ids = new Set([...document.querySelectorAll('[id]')].map(el => el.id));
  pages.set(pathname.replace(/\/$/, ''), ids);
  if (/^(lessons|rust)\/.+\/index\.html$/.test(file)) {
    assert.equal(document.querySelectorAll('[id^="quiz-"]').length, 1, file);
    assert.ok(document.querySelector('details a[href^="https://"]'), file);
    const skipLink = document.querySelector('body > a[href^="#"]');
    assert.ok(skipLink && skipLink.textContent.includes('跳到正文'), `Missing skip link in ${file}`);
    const mainId = file.startsWith('lessons/') ? 'lesson-main' : 'rust-main';
    assert.ok(document.getElementById(mainId), `Missing skip-link target ${mainId} in ${file}`);
  }
  const canonical = document.querySelector('link[rel="canonical"]');
  if (canonical) {
    const canonicalPath = new URL(canonical.href).pathname;
    assert.ok(canonicalPath.endsWith('/'), `Canonical URL missing trailing slash in ${file}: ${canonicalPath}`);
    assert.equal(canonicalPath, file === '404.html' ? `${base}/404/` : pathname, `Canonical URL mismatch in ${file}`);
  }
  const ogImage = document.querySelector('meta[property="og:image"]');
  if (ogImage) {
    assert.ok(/\.(png|jpe?g|webp)$/i.test(new URL(ogImage.content).pathname), `Unsupported og:image format in ${file}`);
  }
  if (file === 'projects/index.html') {
    for (const entry of document.querySelectorAll('[data-project]')) projects.add(entry.dataset.project);
  }
  if (/^projects\/[^/]+\/index\.html$/.test(file)) {
    assert.ok(document.querySelector('main astro-island[client="load"]'), `No project interaction in ${file}`);
    assert.ok(document.querySelector('main details a[href]'), `No companion reading in ${file}`);
  }
  if (file === 'progress/index.html') {
    assert.ok(document.querySelector('input[type="file"]'), 'Missing backup control');
    assert.ok(document.body.innerHTML.includes('lab-order-book') && document.body.innerHTML.includes('r02-btreemap'), 'Missing backup ID lists');
  }
  for (const element of document.querySelectorAll('a[href]')) {
    const link = new URL(element.href);
    if (link.origin === 'https://example.test') {
      assert.ok(
        link.pathname.endsWith('/') || isAssetPath(link.pathname),
        `Internal link missing trailing slash from ${file}: ${link.pathname}`,
      );
      links.push([file, link]);
    }
  }
  window.close();
}
assert.ok(projects.size >= 5, 'Missing project entries');
const sitemap = readFileSync('dist/sitemap.xml', 'utf8');
for (const loc of [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])) {
  assert.ok(new URL(loc).pathname.endsWith('/'), `Sitemap entry missing trailing slash: ${loc}`);
}
for (const path of ['review', 'progress', 'projects', ...Array.from(projects, id => `projects/${id}`)]) {
  assert.ok(pages.has(`${base}/${path}`), `Missing route: ${path}`);
  assert.ok(sitemap.includes(`${base}/${path}/</loc>`), `Missing trailing-slash sitemap entry: ${path}`);
}
for (const [file, link] of links) {
  const ids = pages.get(link.pathname.replace(/\/$/, ''));
  assert.ok(ids, `Broken route from ${file} to ${link.pathname}`);
  if (link.hash) assert.ok(ids.has(decodeURIComponent(link.hash.slice(1))), `Missing anchor from ${file}: ${link}`);
}
console.log(`Verified ${links.length} links on ${pages.size} pages under ${base || '/'}.`);
