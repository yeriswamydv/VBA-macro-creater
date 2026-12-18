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
    for (const preset of ['plate', 'freestyle', 'profile', 'flange']) {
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

    // 3b. Open Parameters & Preview on Profile preset: verify 3D mesh (> 8 vertices) and 2D Top (10 numbered corners, bbox, zero errors)
    await page.click('[data-preset="profile"]');
    await page.click('#generateBtn');
    await page.click('[data-tab="params"]');
    await page.click('#previewIsoBtn');
    const threeVerts = await page.evaluate(() => (window.__swGetThreeVertexCount ? window.__swGetThreeVertexCount() : 0));
    assert.ok(threeVerts > 24, `Expected non-box 3D PROFILE mesh (> 24 vertices), got ${threeVerts}`);
    await page.click('#preview2dBtn');
    const prof2d = await page.evaluate(() => ({
      dim: document.getElementById('schematicDimLabel')?.textContent || '',
      corners: document.querySelectorAll('#schematicSvg .profile-corner-label').length,
      edgeAnglesDefault: document.querySelectorAll('#schematicSvg .profile-edge-angle').length,
      hasPath: !!document.querySelector('#schematicSvg path')
    }));
    assert.strictEqual(prof2d.hasPath, true, '2D Top SVG missing <path> for PROFILE');
    assert.strictEqual(prof2d.corners, 10, `Expected 10 numbered corners in 2D Top, got ${prof2d.corners}`);
    assert.strictEqual(prof2d.edgeAnglesDefault, 0, 'Edge angles should be off by default');
    assert.ok(prof2d.dim.includes('60.0 × 75.0 × 50'), `Expected 60.0 × 75.0 × 50 in dim label, got "${prof2d.dim}"`);
    await page.click('#toggleAnglesBtn');
    const edgeAnglesOn = await page.evaluate(() => document.querySelectorAll('#schematicSvg .profile-edge-angle').length);
    assert.strictEqual(edgeAnglesOn, 10, `Expected 10 edge angle labels when Angles toggled on, got ${edgeAnglesOn}`);
    await page.click('#toggleAnglesBtn');
    assert.strictEqual(pageErrors.length, 0, `Page errors on PROFILE preview: ${pageErrors.join(' | ')}`);
    console.log(`PASS: PROFILE 3D (${threeVerts} vertices) & 2D Top (${prof2d.corners} corners, "${prof2d.dim}")`);

    // 3c. Open Draft helper, run one input of each form, verify preview table & closure status with zero errors
    const convHidden = await page.evaluate(() => document.getElementById('convBody')?.classList.contains('hidden'));
    if (convHidden) await page.click('[data-collapse="convBody"]');
    await page.fill('#jsonConvInput', 'x+20,y+15\ndx 20 dy -15\nright 20\n@25<36.87\nangle 135 length 30');
    await page.click('#draftProfileBtn');
    const draftRes = await page.evaluate(() => ({
      rows: document.querySelectorAll('#draftPreviewTableBody tr').length,
      status: document.getElementById('draftStatusMsg')?.textContent || '',
      jsonVal: document.getElementById('designInput')?.value || ''
    }));
    assert.strictEqual(draftRes.rows, 5, `Expected 5 drafted segment rows, got ${draftRes.rows}`);
    assert.ok(draftRes.status.includes('Does not close: gap X ='), `Expected open-gap status, got "${draftRes.status}"`);
    assert.ok(draftRes.jsonVal.includes('"type": "PROFILE"'), 'Expected PROFILE JSON in Design Data Input');
    assert.strictEqual(pageErrors.length, 0, `Page errors after Draft helper: ${pageErrors.join(' | ')}`);
    console.log(`PASS: Draft helper produced ${draftRes.rows} segments ("${draftRes.status}")`);

    // 3d. Run a bad/too-short draft after a good one and verify table is cleared and hidden
    await page.fill('#jsonConvInput', '25<36.87');
    await page.click('#draftProfileBtn');
    const badDraftRes = await page.evaluate(() => {
      const wrap = document.getElementById('draftPreviewWrap');
      return {
        rows: document.querySelectorAll('#draftPreviewTableBody tr').length,
        hiddenClass: wrap ? wrap.classList.contains('hidden') : false,
        visible: wrap ? wrap.offsetParent !== null : true,
        status: document.getElementById('draftStatusMsg')?.textContent || ''
      };
    });
    assert.strictEqual(badDraftRes.rows, 0, `Expected 0 rows after failed draft, got ${badDraftRes.rows}`);
    assert.strictEqual(badDraftRes.hiddenClass, true, 'Expected #draftPreviewWrap to have hidden class after failed draft');
    assert.strictEqual(badDraftRes.visible, false, 'Expected #draftPreviewWrap to not be visible after failed draft');
    assert.ok(badDraftRes.status.includes('at least 2 moves'), `Expected too-few-moves status, got "${badDraftRes.status}"`);
    assert.strictEqual(pageErrors.length, 0, `Page errors after failed Draft helper: ${pageErrors.join(' | ')}`);
    console.log('PASS: Failed draft cleared and hid preview table');

    // 3e. Verify Report tab imports report.json, sorts FAIL first, and lists notBuilt items
    await page.click('[data-tab="report"]');
    const rptCheck = await page.evaluate(() => {
      window.__swLoadReportJson({
        tool: 'SW MacroForge',
        version: '2.7.0',
        fingerprint: 'A0A62604',
        swVersion: '2022 SP1',
        spec: { type: 'PROFILE', plane: 'Front Plane', thk: 50, partNumber: 'T1' },
        checks: [
          { id: 'envelope.x', expected: 60.0, measured: 60.0, tol: 0.05, unit: 'mm', status: 'PASS' },
          { id: 'mass', expected: 0.4215, measured: 0.4000, tol: 0.0042, unit: 'kg', status: 'FAIL' },
          { id: 'material', expected: 1, measured: 0, tol: 0, unit: 'bool', status: 'WARN' },
          { id: 'surface', expected: 1, measured: 0, tol: 0, unit: 'bool', status: 'NOT CHECKED' }
        ],
        notBuilt: ['Example ignored note'],
        materialAssigned: false
      });
      const rows = Array.from(document.querySelectorAll('#reportChecksTableBody tr'));
      return {
        verdict: document.getElementById('reportVerdictBanner')?.textContent || '',
        firstStatus: rows[0]?.getAttribute('data-status') || '',
        rowCount: rows.length,
        nbCount: document.querySelectorAll('#reportNotBuiltList li').length
      };
    });
    assert.strictEqual(rptCheck.verdict, 'Verdict: FAIL', `Expected FAIL verdict, got "${rptCheck.verdict}"`);
    assert.strictEqual(rptCheck.firstStatus, 'FAIL', `Expected FAIL sorted first, got "${rptCheck.firstStatus}"`);
    assert.strictEqual(rptCheck.rowCount, 4, `Expected 4 report rows, got ${rptCheck.rowCount}`);
    assert.strictEqual(rptCheck.nbCount, 1, `Expected 1 notBuilt item, got ${rptCheck.nbCount}`);
    assert.strictEqual(pageErrors.length, 0, `Page errors on Report tab: ${pageErrors.join(' | ')}`);
    console.log(`PASS: Report tab verified (${rptCheck.rowCount} rows, failures-first, "${rptCheck.verdict}")`);

    // 3f. Verify Build Plan JSON viewer and Download plan.json button inside Advanced Options
    const planCheck = await page.evaluate(() => {
      const btn = document.getElementById('downloadPlanBtn');
      const pre = document.getElementById('buildPlanPreview');
      if (!btn || !pre) return { ok: false, reason: 'Missing build plan elements' };
      const parsed = JSON.parse(pre.textContent || '{}');
      return { ok: true, schema: parsed.schema, stepsCount: Array.isArray(parsed.steps) ? parsed.steps.length : 0, disabled: btn.disabled };
    });
    assert.strictEqual(planCheck.ok, true, `Build plan UI check failed: ${planCheck.reason || ''}`);
    assert.strictEqual(planCheck.disabled, false, 'Expected #downloadPlanBtn to be enabled for valid spec');
    assert.strictEqual(planCheck.schema, 'macroforge.buildplan/1', `Expected schema macroforge.buildplan/1, got "${planCheck.schema}"`);
    assert.ok(planCheck.stepsCount > 0, `Expected non-empty plan steps, got ${planCheck.stepsCount}`);
    console.log(`PASS: Build plan JSON viewer & Download plan.json verified (${planCheck.schema}, ${planCheck.stepsCount} steps)`);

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
