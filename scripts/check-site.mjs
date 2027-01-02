import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import assert from 'node:assert/strict';
import { ids as practice } from '../src/data/generated/practiceIds.ts';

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
  const idList = [...document.querySelectorAll('[id]')].map(el => el.id);
  assert.equal(new Set(idList).size, idList.length, `Duplicate id in ${file}`);
  const ids = new Set(idList);
  pages.set(pathname.replace(/\/$/, ''), ids);
  const skipLink = document.querySelector('body > a[href^="#"]');
  assert.ok(skipLink && skipLink.textContent.includes('跳到正文'), `Missing skip link in ${file}`);
  const skipTarget = skipLink.getAttribute('href').slice(1);
  assert.ok(document.getElementById(skipTarget), `Missing skip-link target #${skipTarget} in ${file}`);
  if (/^(lessons|rust)\/.+\/index\.html$/.test(file)) {
    assert.equal(document.querySelectorAll('[id^="quiz-"]').length, 1, file);
    assert.ok(document.querySelector('details a[href^="https://"]'), file);
    const prose = document.querySelector('.lesson-prose').cloneNode(true);
    prose.querySelectorAll('pre, code, script, style, astro-island').forEach(el => el.remove());
    assert.doesNotMatch(prose.textContent, /\*\*|\$(?:O\(|2\^)/, `Unrendered MDX markup in ${file}`);
    const mainId = file.startsWith('lessons/') ? 'lesson-main' : 'rust-main';
    assert.equal(skipTarget, mainId, `Skip link should target ${mainId} in ${file}`);
  }
  assert.equal(document.querySelector('link[rel="sitemap"]')?.getAttribute('href'), `${base}/sitemap.xml`);
  if (['progress/index.html', 'review/index.html'].includes(file)) {
    assert.match(document.querySelector('meta[name="robots"]')?.content || '', /noindex/);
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
  if (file === 'index.html') {
    const data = JSON.parse(document.getElementById('home-progress-data')?.textContent || '{}');
    assert.ok(data.lessons?.length > 0 && data.terms?.length > 0, 'Missing embedded homepage progress data');
    assert.deepEqual(data.labs, practice.labs, 'Homepage lab whitelist differs from progress page');
    assert.deepEqual(data.terms, practice.terms, 'Homepage term whitelist differs from progress page');
    assert.equal(data.lessons[0].order, '01', 'Homepage lesson metadata order mismatch');
  }
  if (file === 'rust/index.html') {
    const dataEl = document.getElementById('rust-progress-data');
    const chapters = JSON.parse(dataEl?.dataset.chapters || '[]');
    const trackA = JSON.parse(dataEl?.dataset.trackA || '[]');
    const trackB = JSON.parse(dataEl?.dataset.trackB || '[]');
    assert.ok(chapters.length > 0 && trackA.length > 0 && trackB.length > 0, 'Missing embedded rust progress data');
  }
  for (const element of document.querySelectorAll('a[href]')) {
    const link = new URL(element.href);
    const sourcePrefix = 'https://github.com/wsafight/rust-quant-trading-book/blob/main/';
    if (link.href.startsWith(sourcePrefix)) {
      const localFile = link.href.slice(sourcePrefix.length).split(/[?#]/)[0];
      assert.ok(statSync(localFile, { throwIfNoEntry: false })?.isFile(), `Missing source ${localFile} in ${file}`);
    }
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
assert.equal(existsSync('dist/robots.txt'), !base);
if (!base) assert.match(readFileSync('dist/robots.txt', 'utf8'), /Sitemap: https:\/\/[^/]+\/sitemap\.xml/);
const sitemap = readFileSync('dist/sitemap.xml', 'utf8');
for (const loc of [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])) {
  assert.ok(new URL(loc).pathname.endsWith('/'), `Sitemap entry missing trailing slash: ${loc}`);
}
for (const path of ['review', 'progress', 'projects', ...Array.from(projects, id => `projects/${id}`)]) {
  assert.ok(pages.has(`${base}/${path}`), `Missing route: ${path}`);
  const publicPage = !['progress', 'review'].includes(path);
  assert.equal(sitemap.includes(`${base}/${path}/</loc>`), publicPage, `Unexpected sitemap coverage: ${path}`);
}
for (const [file, link] of links) {
  const ids = pages.get(link.pathname.replace(/\/$/, ''));
  assert.ok(ids, `Broken route from ${file} to ${link.pathname}`);
  if (link.hash) assert.ok(ids.has(decodeURIComponent(link.hash.slice(1))), `Missing anchor from ${file}: ${link}`);
}
console.log(`Verified ${links.length} links on ${pages.size} pages under ${base || '/'}.`);
