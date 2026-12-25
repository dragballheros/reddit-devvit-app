import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = fileURLToPath(new URL('../dist/client/', import.meta.url));
const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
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

const defaultChrome = process.platform === 'win32'
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  : '/usr/bin/google-chrome';
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? defaultChrome,
  args: ['--no-sandbox', '--disable-gpu'],
  headless: true,
});

const inspect = async (pagePath, viewport) => {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  await page.goto(`http://127.0.0.1:${port}${pagePath}`, { waitUntil: 'networkidle0' });
  await new Promise((resolve) => setTimeout(resolve, 400));
  const report = await page.evaluate(() => {
    const scrolling = [];
    const blocked = [];
    const nodes = [document.documentElement, document.body, document.getElementById('root'), ...document.querySelectorAll('*')];
    for (const node of nodes) {
      if (!(node instanceof HTMLElement)) continue;
      const style = getComputedStyle(node);
      const overflowY = style.overflowY;
      const overflowX = style.overflowX;
      if ((overflowY === 'auto' || overflowY === 'scroll' || overflowX === 'auto' || overflowX === 'scroll') && (node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1)) {
        scrolling.push(`${node.tagName.toLowerCase()}.${node.className}`);
      }
      if (style.touchAction === 'none' || style.overscrollBehavior === 'none' || style.overscrollBehaviorY === 'none') {
        blocked.push(`${node.tagName.toLowerCase()}.${node.className}:${style.touchAction}/${style.overscrollBehavior}`);
      }
    }
    return {
      scrolling,
      blocked,
      docOverflow: document.documentElement.scrollHeight > window.innerHeight + 1,
    };
  });
  await page.close();
  return report;
};

try {
  for (const viewport of [
    { width: 288, height: 320 },
    { width: 390, height: 350 },
    { width: 320, height: 512 },
    { width: 390, height: 512 },
    { width: 880, height: 512 },
  ]) {
    const report = await inspect('/splash.html', viewport);
    assert.deepEqual(report.scrolling, [], `inline splash scrolled at ${viewport.width}x${viewport.height}: ${report.scrolling.join(', ')}`);
    assert.deepEqual(report.blocked, [], `inline splash blocked gestures at ${viewport.width}x${viewport.height}: ${report.blocked.join(', ')}`);
    assert.equal(report.docOverflow, false, `inline document overflowed at ${viewport.width}x${viewport.height}`);
  }
  console.log('INLINE_SCROLL_CHECK_PASS');
} finally {
  await browser.close();
  server.close();
}
