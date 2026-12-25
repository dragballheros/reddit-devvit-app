import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { devices, webkit } from 'playwright';

const root = fileURLToPath(new URL('../dist/client/', import.meta.url));
const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  const file = url.pathname === '/' ? 'splash.html' : url.pathname.slice(1);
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

const assertGlassCoversCards = async (page, label) => {
  const cards = await page.evaluate(() => {
    const insetPx = (value) => {
      const parsed = Number.parseFloat(value);
      return Number.isFinite(parsed) ? parsed : Number.NaN;
    };
    return [...document.querySelectorAll('.portal-button')].map((button, index) => {
      const box = button.getBoundingClientRect();
      const style = getComputedStyle(button);
      const after = getComputedStyle(button, '::after');
      const before = getComputedStyle(button, '::before');
      const layers = ['.portal-button__glass', '.portal-button__sheen', '.portal-button__rim', '.portal-button__vignette'].map((selector) => {
        const layer = button.querySelector(selector);
        if (!layer) return { selector, missing: true };
        const layerBox = layer.getBoundingClientRect();
        return {
          selector,
          missing: false,
          left: layerBox.left,
          right: layerBox.right,
          width: layerBox.width,
        };
      });
      return {
        index,
        overflow: style.overflow,
        overflowX: style.overflowX,
        cardLeft: box.left,
        cardRight: box.right,
        cardWidth: box.width,
        afterLeft: insetPx(after.left),
        afterRight: insetPx(after.right),
        afterWidth: insetPx(after.width),
        beforeLeft: insetPx(before.left),
        beforeRight: insetPx(before.right),
        beforeWidth: insetPx(before.width),
        layers,
      };
    });
  });

  assert.ok(cards.length > 0, `${label} rendered no community cards`);
  for (const card of cards) {
    assert.ok(
      card.overflow === 'hidden' || card.overflowX === 'hidden' || card.overflow === 'clip' || card.overflowX === 'clip',
      `${label} card ${card.index} is not clipped`,
    );
    assert.ok(card.afterLeft <= 1, `${label} card ${card.index} highlight left inset ${card.afterLeft}`);
    assert.ok(card.afterRight <= 1, `${label} card ${card.index} highlight right inset ${card.afterRight}`);
    assert.ok(
      Math.abs(card.afterWidth - card.cardWidth) <= 2,
      `${label} card ${card.index} highlight width ${card.afterWidth} does not cover card width ${card.cardWidth}`,
    );
    assert.ok(card.beforeLeft <= 1, `${label} card ${card.index} border left inset ${card.beforeLeft}`);
    assert.ok(card.beforeRight <= 1, `${label} card ${card.index} border right inset ${card.beforeRight}`);
    assert.ok(
      Math.abs(card.beforeWidth - card.cardWidth) <= 2,
      `${label} card ${card.index} border width ${card.beforeWidth} does not cover card width ${card.cardWidth}`,
    );
    for (const layer of card.layers) {
      assert.equal(layer.missing, false, `${label} card ${card.index} missing ${layer.selector}`);
      assert.ok(
        Math.abs(layer.left - card.cardLeft) <= 1.5,
        `${label} card ${card.index} ${layer.selector} left ${layer.left} != card left ${card.cardLeft}`,
      );
      assert.ok(
        Math.abs(layer.right - card.cardRight) <= 1.5,
        `${label} card ${card.index} ${layer.selector} right ${layer.right} != card right ${card.cardRight}`,
      );
    }
  }
};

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
      await assertGlassCoversCards(page, label);
      await page.waitForTimeout(3000);
      assertFits(await measure(page), `${label} after 3s`);
      await assertGlassCoversCards(page, `${label} after 3s`);
      if (pagePath === '/splash.html' && deviceName === 'iPhone 14 Pro Max') {
        const paging = await page.evaluate(() => ({
          rendered: document.querySelectorAll('.portal-button').length,
          cardHeight: document.querySelector('.portal-button')?.getBoundingClientRect().height ?? 0,
          nextVisible: [...document.querySelectorAll('.menu__controls button')].some((button) => button.textContent?.trim() === 'Next'),
          appHeight: document.querySelector('.app--inline')?.getBoundingClientRect().height ?? 0,
          viewportHeight: window.innerHeight,
          bodyOverflowY: getComputedStyle(document.body).overflowY,
        }));
        assert.ok(paging.rendered > 0 && paging.rendered <= 4, `inline rendered ${paging.rendered} cards instead of at most four`);
        assert.equal(paging.nextVisible, true, 'inline paging controls did not expose the next page');
        assert.ok(Math.abs(paging.appHeight - paging.viewportHeight) <= 1, `inline app height ${paging.appHeight} differs from viewport ${paging.viewportHeight}`);
        assert.equal(paging.bodyOverflowY, 'hidden', `inline body overflow-y is ${paging.bodyOverflowY}`);
        assert.ok(paging.cardHeight >= 44, `inline card height ${paging.cardHeight} is below 44px`);
      }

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
  for (const effect of ['fire', 'water', 'petals', 'light']) {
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
    await page.waitForSelector('.intro--revealing', { timeout: 8000 });
    await page.waitForTimeout(600);
    assertFits(await measure(page), `iPhone 14 Pro Max ${effect} mid-transition`);
    await context.close();
  }

  for (const communityIcon of ['/icon.png', null]) {
    const context = await browser.newContext({ ...devices['iPhone 14 Pro Max'] });
    const page = await context.newPage();
    await page.route('**/api/runtime-config', (route) => route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        config: {
          welcomeGif: '/welcome.png',
          welcomeGifVariants: ['/welcome.png'],
          welcomeTransition: 'default',
          buttons: [],
        },
        isModerator: false,
        username: 'AdOrganic5285',
        subredditName: 'communitypro_dev',
        communityIcon,
      }),
    }));
    await page.route('**/welcome.png', (route) => route.fulfill({ contentType: 'image/png', body: pixel }));
    await page.route('**/icon.png', (route) => route.fulfill({ contentType: 'image/png', body: pixel }));
    await page.goto(`http://127.0.0.1:${port}/expanded.html`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.intro__icon-shell', { timeout: 8000 });
    const intro = await page.evaluate(() => {
      const shell = document.querySelector('.intro__icon-shell');
      const box = shell?.getBoundingClientRect();
      return {
        width: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        scrollX: window.scrollX,
        iconWidth: box?.width ?? 0,
        iconLeft: box?.left ?? -1,
        iconRight: box?.right ?? 9999,
        hasImage: Boolean(document.querySelector('.intro__icon')),
        monogram: document.querySelector('.intro__icon-monogram')?.textContent ?? '',
      };
    });
    const label = communityIcon ? 'intro with icon' : 'intro without icon';
    assert.equal(intro.scrollWidth, intro.width, `${label} scrollWidth ${intro.scrollWidth} != ${intro.width}`);
    assert.equal(intro.scrollX, 0, `${label} scrollX ${intro.scrollX}`);
    assert.ok(intro.iconWidth / intro.width >= 0.4 && intro.iconWidth / intro.width <= 0.45, `${label} icon width ratio ${intro.iconWidth / intro.width}`);
    assert.ok(intro.iconLeft >= 0 && intro.iconRight <= intro.width, `${label} icon overflowed`);
    if (communityIcon) assert.equal(intro.hasImage, true, 'intro should show the community icon');
    else assert.equal(intro.monogram, 'CD', 'intro should fall back to subreddit initials');
    await context.close();
  }
  console.log('WEBKIT_LAYOUT_CHECK_PASS');
} finally {
  await browser.close();
  server.close();
}
