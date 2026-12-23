import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { devices, webkit } from 'playwright';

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

const measure = (page) => page.evaluate(() => {
  const width = window.innerWidth;
  const visible = [];
  for (const el of document.querySelectorAll('body *')) {
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
    if (box.width === 0 && box.height === 0) continue;
    visible.push({
      name: `${el.tagName.toLowerCase()}${el.className ? `.${String(el.className).trim().replace(/\s+/g, '.')}` : ''}`,
      left: box.left,
      right: box.right,
    });
  }
  return {
    width,
    scrollWidth: document.documentElement.scrollWidth,
    scrollX: window.scrollX,
    visible,
  };
});

const assertFits = (report, label) => {
  assert.ok(
    report.scrollWidth <= report.width,
    `${label} document scrollWidth ${report.scrollWidth} exceeds innerWidth ${report.width}`,
  );
  assert.equal(report.scrollX, 0, `${label} window.scrollX is ${report.scrollX}`);
  assert.ok(report.visible.length > 0, `${label} rendered no visible elements`);
  for (const el of report.visible) {
    assert.ok(el.left >= 0, `${label} ${el.name} left edge ${el.left} is offscreen`);
    assert.ok(el.right <= report.width, `${label} ${el.name} right edge ${el.right} exceeds ${report.width}`);
  }
};

try {
  for (const deviceName of ['iPhone 14 Pro Max', 'iPhone 13']) {
    const device = devices[deviceName];
    assert.equal(device.isMobile, true, `${deviceName} must be mobile`);
    assert.equal(device.hasTouch, true, `${deviceName} must have touch`);
    assert.equal(device.deviceScaleFactor, 3, `${deviceName} must use deviceScaleFactor 3`);

    for (const pagePath of ['/splash.html', '/expanded.html']) {
      const context = await browser.newContext({ ...device });
      const page = await context.newPage();
      await page.goto(`http://127.0.0.1:${port}${pagePath}`, { waitUntil: 'networkidle' });
      const label = `${deviceName} ${pagePath}`;
      assertFits(await measure(page), `${label} after load`);
      await page.waitForTimeout(3000);
      assertFits(await measure(page), `${label} after 3s`);

      await page.addStyleTag({
        content: `
          html, body, #root, .app, .menu, .menu__content, .portal-grid, .portal-button, .menu__petals, .intro {
            overflow: visible !important;
            overflow-x: visible !important;
          }
        `,
      });
      const unclipped = await page.evaluate(() => ({
        width: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
      }));
      assert.ok(
        unclipped.scrollWidth <= unclipped.width,
        `${label} unclipped scrollWidth ${unclipped.scrollWidth} exceeds innerWidth ${unclipped.width}`,
      );
      await context.close();
    }
  }

  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  for (const effect of ['fire', 'water', 'petals', 'glass', 'light']) {
    const context = await browser.newContext({ ...devices['iPhone 14 Pro Max'] });
    const page = await context.newPage();
    await page.route('**/api/runtime-config', (route) => route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        config: {
          welcomeGif: '/welcome.png',
          welcomeGifVariants: ['/welcome.png'],
          welcomeTransition: effect,
          welcomeTransitionLoop: true,
          buttons: [],
        },
        isModerator: false,
      }),
    }));
    await page.route('**/welcome.png', (route) => route.fulfill({ contentType: 'image/png', body: pixel }));
    await page.goto(`http://127.0.0.1:${port}/expanded.html`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);
    assertFits(await measure(page), `iPhone 14 Pro Max ${effect} mid-transition`);
    await context.close();
  }
  console.log('WEBKIT_LAYOUT_CHECK_PASS');
} finally {
  await browser.close();
  server.close();
}
