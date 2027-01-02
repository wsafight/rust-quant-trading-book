import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';

const base = (process.env.SITE_BASE || '').replace(/\/$/, '');
const files = new Set(readdirSync('dist', { recursive: true }));
const types = {
  html: 'text/html',
  js: 'text/javascript',
  css: 'text/css',
  svg: 'image/svg+xml',
  png: 'image/png',
};
const js = [...files].filter((f) => f.endsWith('.js')).map((f) => gzipSync(readFileSync(`dist/${f}`)).length);
const total = js.reduce((a, b) => a + b, 0);
assert.ok(
  js.length && Math.max(...js) < 80 * 1024 && total < 400 * 1024,
  `JS budget: max ${Math.max(...js)}, total ${total} gzip bytes`,
);

// Serve the built artifact, not the dev server, and reject root-relative leaks under Pages.
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const file = path.slice(base.length + 1) + (path.endsWith('/') ? 'index.html' : '');
  const mime = types[file.split('.').at(-1)];
  if (!path.startsWith(`${base}/`) || !files.has(file) || !mime) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': `${mime}; charset=utf-8` }).end(readFileSync(`dist/${file}`));
});
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const context = await browser.newContext({
    reducedMotion: 'reduce',
    viewport: { width: 375, height: 820 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(response.url());
  });
  const routes = [...readFileSync('dist/sitemap.xml', 'utf8').matchAll(/<loc>(.*?)<\/loc>/g)].map(
    (m) => new URL(m[1]).pathname,
  );
  const chapters = routes.filter((path) => /\/(lessons|rust)\/[^/]+\/$/.test(path));
  assert.ok(chapters.length >= 78);
  const visit = async (path) => {
    const response = await page.goto(origin + path);
    assert.equal(response.status(), 200, path);
  };
  const lesson = (code) => visit(chapters.find((route) => route.includes(`/lessons/${code}-`)));
  const hydrate = async (control) => {
    await control.scrollIntoViewIfNeeded();
    await control
      .page()
      .waitForFunction(
        (el) => !el.closest('astro-island')?.hasAttribute('ssr'),
        await control.elementHandle(),
        { timeout: 8000 },
      );
  };
  const click = (name) => page.getByRole('button', { name }).first().click();
  let sliders = 0;
  for (const path of chapters) {
    await visit(path);
    await page.locator('main details').evaluateAll((els) =>
      els.forEach((el) => {
        el.open = true;
      }),
    );
    for (const width of [320, 375, 390]) {
      await page.setViewportSize({ width, height: 820 });
      const actual = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(actual <= width, `${path} overflows ${width}px (${actual})`);
    }
    const controls = page.getByRole('slider');
    const count = await controls.count();
    sliders += count;
    if (count) {
      await hydrate(controls.first());
      assert.equal(await page.getByRole('slider', { name: /\S/ }).count(), count, `Unnamed slider: ${path}`);
    }
  }
  assert.ok(sliders >= 110);
  await lesson('01');
  const terms = page.locator('button[data-term]');
  assert.ok(await terms.count() > 1);
  assert.equal(await page.locator('astro-island button[data-term]').count(), 0);
  const trigger = page.locator('button[data-term="bid-ask"]').first();
  await trigger.press('Enter');
  const popover = page.locator('#term-popover');
  await popover.getByText(/买一是当前所有买家/).waitFor();
  assert.equal(await popover.evaluate(el => document.activeElement === el), true);
  await page.keyboard.press('Escape');
  assert.equal(await trigger.evaluate(el => document.activeElement === el), true);
  assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
  await lesson('12');
  const position = page.getByRole('slider', { name: /当前持仓/ });
  await hydrate(position);
  await page.getByRole('slider', { name: /在途买单/ }).press('End');
  const uncertain = page.getByRole('slider', { name: /未知买单/ });
  await uncertain.press('End');
  await uncertain.press('ArrowLeft');
  await position.press('Home');
  for (let i = 0; i < 10; i++) await position.press('ArrowRight');
  await click('切换买卖');
  await page.getByText(/本单无法保证只减仓/).waitFor();
  await lesson('23');
  await hydrate(page.getByRole('button', { name: '尾部截断' }));
  await click('尾部截断');
  await page.getByText(/23,—/).waitFor();
  assert.doesNotMatch(await page.locator('main').innerText(), /20,104|21,102|22,98|23,96/);
  await lesson('25');
  await hydrate(page.getByRole('button', { name: /按登记的/ }));
  assert.doesNotMatch(await page.locator('main').innerText(), /976\.383/);
  await click('按登记的');
  await page.getByText(/基准末值 976\.383/).waitFor();
  await page.reload();
  await hydrate(page.getByRole('button', { name: /按登记的/ }));
  await page.getByText(/已揭晓 1 次/).waitFor();
  await visit(`${base}/projects/trend/`);
  await hydrate(page.getByRole('button', { name: /冻结并揭晓/ }));
  await click('冻结并揭晓');
  for (const answer of ['6', '977', '-18.408']) {
    await page.locator('form input').fill(answer);
    await click('核对答案');
  }
  const download = page.waitForEvent('download');
  await page.locator('a[download="trend.md"]').click();
  const report = readFileSync(await (await download).path(), 'utf8');
  assert.match(report, /已揭晓 2 次/);
  assert.match(report, /24\|99\|0\|0\|976\.383/);
  await lesson('27');
  const note = '手数 < 1 或 价格 > 110';
  await hydrate(page.locator('textarea'));
  await page.locator('textarea').fill(note);
  const exported = page.waitForEvent('download');
  await page.locator('a[download="trend-report.md"]').click();
  const markdown = readFileSync(await (await exported).path(), 'utf8');
  assert.ok(markdown.includes(`\n    ${note}\n`));
  assert.equal(markdown.match(/^\|\d+\|/gm)?.length, 24);
  assert.match(markdown, /代码版本：[a-f0-9]{40}|代码版本：unknown/);
  await visit(`${base}/progress/`);
  await click('仅 Rust');
  const resources = await page.evaluate(() => performance.getEntriesByType('resource').map(e => e.name));
  assert.ok(!resources.some(url => /\/glossary[.-]/i.test(url)), 'Progress page eagerly fetched the glossary');
  assert.equal(await page.locator('tbody tr').count(), 6);
  await click('搜索');
  await page.getByLabel('搜索课程、术语或 Rust 概念').fill('BTreeMap');
  await page.getByRole('option').first().waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.match(await page.evaluate(() => document.activeElement?.textContent), /搜索/);
  const backup = page.waitForEvent('download');
  await click('导出学习记录');
  const json = JSON.parse(readFileSync(await (await backup).path(), 'utf8'));
  assert.ok(json.progress.exploredTerms.includes('bid-ask'));
  assert.ok(json.progress.completedProjects.includes('trend'));
  assert.ok(json.progress.completedLabs.includes('project-27'));
  await visit(`${base}/`);
  assert.ok(json.progress.completedLabs.includes('lab-worst-case-risk'));
  const home = JSON.parse(await page.locator('#home-progress-data').textContent());
  const expected = `${json.progress.completedLabs.length} / ${home.labs.length}`;
  await page.locator('#home-labs-done').filter({ hasText: expected }).waitFor();
  page.once('dialog', (dialog) => dialog.accept());
  await click('重置进度');
  assert.equal(await page.evaluate(() => localStorage.getItem('quant-reveals-v1')), null);
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw Error('quota');
    };
  });
  await lesson('01');
  const option = page.locator('#quiz-01 button').first();
  await hydrate(option);
  await option.click();
  await page.getByText(/本次作答未保存/).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    `Chromium: ${chapters.length} chapters, ${sliders} named sliders, 3 widths, research, progress and search passed. JS gzip total ${total} bytes.`,
  );
} finally {
  await browser.close();
  server.close();
}
