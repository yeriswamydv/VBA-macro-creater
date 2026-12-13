// Playwright Browser & Offline Smoke Test for SW MacroForge
// Setup once: npm install playwright && npx playwright install chromium
// Run: node tests/browser_test.js
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');

let chromium;
try {
  ({ chromium } = require('playwright'));
} catch (_) {
  ({ chromium } = require('/tmp/pw-test/node_modules/playwright'));
}

const ROOT_DIR = path.resolve(__dirname, '..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      const rel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
      const fullPath = path.resolve(ROOT_DIR, rel);
      if (!fullPath.startsWith(ROOT_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

(async () => {
  const { server, baseUrl } = await startServer();
  const launchOpts = { headless: true };
  const browser = await chromium.launch(launchOpts);

  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const page = await context.newPage();

    const pageErrors = [];
    const consoleErrors = [];
    const externalRequests = [];

    page.on('pageerror', (err) => pageErrors.push(err.message || String(err)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.route('**/*', (route) => {
      const url = route.request().url();
      if (url.startsWith(baseUrl) || url.startsWith('file://') || url.startsWith('data:') || url.startsWith('blob:')) {
        return route.continue();
      }
      externalRequests.push(url);
      return route.abort();
    });

    try {
      await page.goto(`${baseUrl}/index.html`, { waitUntil: 'networkidle' });
    } catch (navErr) {
      if (String(navErr).includes('ERR_BLOCKED_BY_ADMINISTRATOR')) {
        await page.goto(`file://${path.join(ROOT_DIR, 'index.html')}`, { waitUntil: 'networkidle' });
      } else {
        throw navErr;
      }
    }

    // 1. Offline & zero-error check
    assert.strictEqual(externalRequests.length, 0, `Blocked external requests: ${externalRequests.join(', ')}`);
    assert.strictEqual(pageErrors.length, 0, `Page errors: ${pageErrors.join(' | ')}`);
    assert.strictEqual(consoleErrors.length, 0, `Console errors: ${consoleErrors.join(' | ')}`);

    // 2. First-load code panel has > 100 lines, Offline Ready badge is visible, and hidden elements stay hidden
    const initialState = await page.evaluate(() => {
      const pre = document.getElementById('vbaOutputPre');
      const lines = pre ? (pre.querySelectorAll('.vba-line').length || (pre.innerText || pre.textContent || '').split('\n').length) : 0;
      const checks = document.getElementById('auditSummaryLabel')?.textContent || '';
      const statusText = document.getElementById('liveStatusText')?.textContent || '';
      const imgWrapVisible = document.getElementById('imgPreviewWrap')?.offsetParent !== null;
      const linterVisible = document.getElementById('vbaLinterBar')?.offsetParent !== null;
      const overflow1366 = document.documentElement.scrollWidth > window.innerWidth;
      const bridgeGone = !document.getElementById('runLiveSwBtn') && !document.getElementById('readActiveSwBtn') && !document.getElementById('bridgeTokenInput');
      return { lines, checks, statusText, imgWrapVisible, linterVisible, overflow1366, bridgeGone, sw: document.documentElement.scrollWidth, iw: window.innerWidth };
    });

    assert.ok(initialState.lines > 100, `Expected > 100 VBA lines on first load, got ${initialState.lines}`);
    assert.notStrictEqual(initialState.checks.trim(), 'Checks: pending', 'Checks label stayed pending on first load');
    assert.strictEqual(initialState.statusText.trim(), 'Offline Ready', `Expected Offline Ready badge, got "${initialState.statusText}"`);
    assert.strictEqual(initialState.imgWrapVisible, false, 'imgPreviewWrap should be hidden on initial load');
    assert.strictEqual(initialState.linterVisible, false, 'vbaLinterBar should be hidden on initial load');
    assert.strictEqual(initialState.overflow1366, false, `Horizontal overflow at 1366px: scrollWidth=${initialState.sw} > innerWidth=${initialState.iw}`);
    assert.strictEqual(initialState.bridgeGone, true, 'Removed bridge buttons or token input still present in DOM');
    console.log(`PASS: 1366px first load (${initialState.lines} VBA lines, "${initialState.checks}", badge="${initialState.statusText}")`);

    // 3. Click Generate for each preset and verify Checks line updates cleanly
    for (const preset of ['plate', 'freestyle', 'flange']) {
      await page.click(`[data-preset="${preset}"]`);
      await page.click('#generateBtn');
      const res = await page.evaluate(() => ({
        lines: (() => { const pre = document.getElementById('vbaOutputPre'); return pre ? (pre.querySelectorAll('.vba-line').length || (pre.innerText || pre.textContent || '').split('\n').length) : 0; })(),
        checks: document.getElementById('auditSummaryLabel')?.textContent || ''
      }));
      assert.ok(res.lines > 50, `Preset ${preset} generated too few lines (${res.lines})`);
      assert.notStrictEqual(res.checks.trim(), 'Checks: pending', `Preset ${preset} left Checks pending`);
      assert.strictEqual(pageErrors.length, 0, `Page errors after preset ${preset}: ${pageErrors.join(' | ')}`);
      console.log(`PASS: Preset "${preset}" generated ${res.lines} lines (${res.checks})`);
    }

    // 4. Check 390px mobile width has no sideways scroll
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileOverflow = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      sw: document.documentElement.scrollWidth,
      iw: window.innerWidth
    }));
    assert.strictEqual(mobileOverflow.overflow, false, `Horizontal overflow at 390px: scrollWidth=${mobileOverflow.sw} > innerWidth=${mobileOverflow.iw}`);
    console.log(`PASS: 390px mobile width has no sideways scroll (${mobileOverflow.sw} <= ${mobileOverflow.iw})`);

    console.log('\nAll Playwright browser & offline smoke tests passed.');
  } finally {
    await browser.close();
    server.close();
  }
})().catch((err) => {
  console.error('BROWSER TEST FAILED:', err);
  process.exit(1);
});
