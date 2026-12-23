import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { webkit } from 'playwright';

const root = new URL('../dist/client', import.meta.url).pathname;
const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  const file = url.pathname === '/' ? '/splash.html' : url.pathname;
  try {
    const body = await readFile(join(root, file));
    res.writeHead(200, { 'content-type': mime[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('missing');
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const browser = await webkit.launch();

const inspect = async (pagePath, viewport) => {
  const page = await browser.newPage({ viewport, isMobile: true, hasTouch: true });
  await page.goto(`http://127.0.0.1:${port}${pagePath}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  const report = await page.evaluate(() => {
    const width = window.innerWidth;
    const cards = [...document.querySelectorAll('.portal-button')].map((card) => {
      const box = card.getBoundingClientRect();
      const label = card.querySelector('.portal-button__label')?.getBoundingClientRect();
      const icon = card.querySelector('.portal-button__icon-shell')?.getBoundingClientRect();
      const labelText = card.querySelector('.portal-button__label')?.textContent ?? '';
      return {
        labelText,
        cardLeft: box.left,
        cardRight: box.right,
        labelLeft: label?.left ?? -1,
        labelRight: label?.right ?? -1,
        iconLeft: icon?.left ?? -1,
        iconRight: icon?.right ?? -1,
      };
    });
    return {
      width,
      scrollWidth: document.documentElement.scrollWidth,
      cards,
    };
  });
  await page.close();
  return report;
};

try {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 430, height: 932 },
  ]) {
    for (const pagePath of ['/splash.html', '/expanded.html']) {
      const report = await inspect(pagePath, viewport);
      assert.ok(report.scrollWidth <= report.width + 1, `${pagePath} overflowed horizontally at ${viewport.width}`);
      assert.ok(report.cards.length > 0, `${pagePath} rendered no cards at ${viewport.width}`);
      for (const card of report.cards) {
        assert.ok(card.cardLeft >= 0, `${card.labelText} card left edge is offscreen`);
        assert.ok(card.cardRight <= report.width + 1, `${card.labelText} card right edge is offscreen`);
        assert.ok(card.labelLeft >= 0 && card.labelRight <= report.width + 1, `${card.labelText} label is offscreen`);
        assert.ok(card.iconLeft >= 0 && card.iconRight <= report.width + 1, `${card.labelText} icon is offscreen`);
        assert.ok(card.labelText.trim().length > 0, 'card label text is missing');
      }
    }
  }
  console.log('WEBKIT_LAYOUT_CHECK_PASS');
} finally {
  await browser.close();
  server.close();
}
