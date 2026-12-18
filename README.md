# SW MacroForge v2.7.1

100% offline-ready SolidWorks VBA macro generator with 2D/3D preview and strict geometry validation.

## How to Run in SolidWorks
1. Click **Copy** (or **Download .bas**) in the VBA Script panel.
2. In SolidWorks, go to **Tools -> Macro -> New...** and save a new `.swp` macro to open the VBA Editor.
3. Either paste the copied code (`Ctrl+A`, `Ctrl+V`) or import the `.bas` file (**File -> Import File...**), then press **F5** to run.

> The generated macro should be tested in a non-production SolidWorks part before use.

## PROFILE Acceptance Tests (`T1`–`T6`, `Front Plane`, `thk = 50 mm`, `AL 7075-T6` @ `2.81 g/cm³`)

| Case | Input Summary | Expected Area (`mm²`) | Expected Volume (`mm³`) | Expected Mass (`kg`) |
| --- | --- | --- | --- | --- |
| **T1** | 10-pt profile: `(0,0) (20,15) (40,0) (60,30) (50,45) (60,75) (30,60) (0,75) (10,45) (0,30)` | `3000.00` | `150,000.00` | `0.4215` |
| **T2** | Rectangle `60 × 75`, four `R5` fillets | `4478.54` | `223,926.99` | `0.6292` |
| **T3** | Rectangle `60 × 75`, four `5 mm` chamfers | `4450.00` | `222,500.00` | `0.6252` |
| **T4** | L-shape `(0,0) (60,0) (60,30) (30,30) (30,75) (0,75)`, `R5` concave fillet at `(30,30)` | `3155.37` | `157,768.25` | `0.4433` |
| **T5** | Rectangle `60 × 75`, one `Ø10` through hole at `(30, 37.5)` | `4421.46` | `221,073.01` | `0.6212` |
| **T6** | Stepped U-bracket: `(0,0) (60,0) (60,75) (45,75) (45,15) (30,15) (30,35) (15,35) (15,75) (0,75)` | `3000.00` | `150,000.00` | `0.4215` |

## Tests

Run the unit, snapshot, and build plan tests:
```bash
node tests/run_tests.js
node tests/snapshot_test.js
node tests/plan_test.js
```

Run the Playwright browser & offline-network smoke test (one-off Playwright install):
```bash
npm install playwright
npx playwright install chromium
node tests/browser_test.js
```


## v2.7.0 — Spec → Build → Verify → Record
- Axis mapping fixed (`GetPartBox` order `[minX, minY, minZ, maxX, maxY, maxZ]` and per-plane `ex`/`ey`/`ez`).
- Macros write `*_report.json` and printable `*_report.html` next to the saved part (or `%TEMP%` if unsaved) with `PASS`, `FAIL`, `WARN`, and `NOT CHECKED` statuses plus `notBuilt`.
- **Report** tab imports `report.json` locally and displays expected vs. measured values with failures first.
- GitHub Actions workflow (`.github/workflows/ci.yml`) runs syntax, unit, and Playwright browser tests.

## v2.7.1 — Build Plan + Snapshot Safety Net
- Added data-only Build Plan (`js/plan.js`, schema `macroforge.buildplan/1`; documented in `docs/BUILDPLAN.md`) and pure VBA writer (`js/vba_writer.js`).
- Added 23 golden snapshot tests (`tests/snapshot_test.js`) and build plan validation/round-trip tests (`tests/plan_test.js`).
- Added read-only Build Plan (JSON) viewer and **Download plan.json** inside Advanced Options.
- Generated `.bas` output remains byte-for-byte identical to `v2.7.0` (including the VBA header version `v2.7.0`).
