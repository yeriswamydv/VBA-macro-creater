# SW MacroForge v2.3.0

100% offline-ready SolidWorks VBA macro generator with 2D/3D preview, strict geometry validation, and optional local SolidWorks COM bridge.

## Tests

Run the unit & offline-asset regression tests:
```bash
node tests/run_tests.js
```

Run the Playwright browser & offline-network smoke test (one-off Playwright install):
```bash
npm install playwright
npx playwright install chromium
node tests/browser_test.js
```
