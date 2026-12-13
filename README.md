# SW MacroForge v2.4.0

100% offline-ready SolidWorks VBA macro generator with 2D/3D preview and strict geometry validation.

## How to Run in SolidWorks
1. Click **Copy** (or **Download .bas**) in the VBA Script panel.
2. In SolidWorks, go to **Tools -> Macro -> New...** and save a new `.swp` macro to open the VBA Editor.
3. Either paste the copied code (`Ctrl+A`, `Ctrl+V`) or import the `.bas` file (**File -> Import File...**), then press **F5** to run.

> The generated macro should be tested in a non-production SolidWorks part before use.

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
