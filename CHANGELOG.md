# Changelog

## v2.7.1 (2026-12-18)
- **Snapshot safety net (`tests/snapshot_cases.js`, `tests/snapshot_test.js`, `tests/snapshots/*.bas`)**: Added 23 deterministic golden `.bas` snapshots covering all 4 presets, `T1`–`T6`, `flange_edge_break`, 3 planes, rectangular hole variants, circular no-bore, mixed profile holes, all note classes, and option toggles (`opt_no_err`, `opt_no_props`, `opt_no_convert`).
- **Build plan layer (`js/plan.js`, `js/vba_writer.js`, `js/generator.js`, `docs/BUILDPLAN.md`)**: Introduced data-only `macroforge.buildplan/1` between validated spec and VBA writer. `js/generator.js` now delegates part generation to `VbaWriter.write(PlanModule.fromSpec(spec, opts), opts)` with 23/23 byte-for-byte parity (keeping `PLAN_GENERATOR_VERSION = '2.7.0'` inside generated VBA headers so snapshots stay unchanged).
- **Plan tests (`tests/plan_test.js`)**: Added 25 tests verifying schema validity, sequential IDs, zero VBA strings in plans, JSON round-trip snapshot parity, determinism, `.` decimal formatting, and `T1`/`T2` invariants.
- **UI & CI (`index.html`, `js/ui.js`, `tests/browser_test.js`, `.github/workflows/ci.yml`)**: Added read-only Build Plan JSON viewer and **Download plan.json** in Advanced Options, updated `browser_test.js`, and added `snapshot_test.js` + `plan_test.js` to CI.

## v2.7.0 (2026-12-18)
- **Edge-break chamfer & note fix (`js/validator.js`, `js/generator.js`, `tests/run_tests.js`)**: Carried `edgeBreakChamfer` (`true` or `{ size, angle }`) through `normalizeAndValidate` for all part types, selected solid body edges inside the macro (`GetBodies2` -> `GetEdges` -> `Select4(True, Nothing)`), verified `EdgeBreak_Chamfer` by feature existence and `IsSuppressed`, kept `"BREAK ALL SHARP EDGES"` under `NOT BUILT` when chamfer is disabled (moving it to `covered` when enabled), and updated the unit test to run the full JSON -> Parser -> Validator -> Generator path.
- **Note classification & edge-break chamfer (`js/generator.js`, `index.html`, `js/ui.js`)**: Sorted notes into `feature` (only group reported as `NOT BUILT`), `finish`, `inspection`, `general` (written to `FinishNotes`/`InspectionNotes`/`GeneralNotes` custom properties and `documentedNotModelled`), and `covered`; added optional `edgeBreakChamfer` (`0.5 × 45°` on selected edges via `InsertFeatureChamfer`) with 32/32 passing unit tests.
- **VBA compile fix & linter (`js/generator.js`, `tests/run_tests.js`)**: Replaced single-line `If ... ElseIf` verdict line with multi-line `If ... End If`, escaped `\T` in `Format(Now, "yyyy-mm-dd\Thh:nn:ss")`, switched HTML class for `NOT CHECKED` to `NOTCHECKED`, and added a VBA lint test across all presets and `T1`–`T6` (30/30 unit tests pass).
- **Envelope axis mapping fix (`js/generator.js`)**: Fixed `GetPartBox(True)` mapping (`by = vBox(4)-vBox(1)`, `bz = vBox(5)-vBox(2)`) and added `getExpectedEnvelope(spec)` for `Front Plane`, `Top Plane`, and `Right Plane`.
- **`report.json` & HTML report (`js/generator.js`)**: Generated macros now write `*_report.json` and printable `*_report.html` with `PASS`, `FAIL`, `WARN`, `NOT CHECKED`, `sketchState`, `notBuilt`, and failures-first ordering.
- **Verify Loop Report tab (`index.html`, `js/ui.js`)**: Added **Report** tab to drag-and-drop or import `report.json` locally, showing verdict banner, metadata, failures-first expected-vs-measured table, and `notBuilt` items.
- **Honest status reporting (`js/generator.js`, `js/ui.js`)**: Header comments and `auditSummaryLabel` now explicitly flag `NOT BUILT: N` whenever notes or edge fillets are not built.
- **CI (`.github/workflows/ci.yml`)**: Added GitHub Actions workflow for `node --check`, `node tests/run_tests.js`, and `node tests/browser_test.js`.
- **Tests (`tests/run_tests.js`, `tests/browser_test.js`)**: Added per-plane envelope tests, report/notBuilt tests (29/29 unit tests pass), and Report tab browser test.

## v2.6.1 (2026-12-14)
- **Draft Profile helper (`js/parser.js`, `index.html`, `js/ui.js`)**:
  - One step = one segment (`x+20,y+15` / `dx 20 dy 15` diagonal, `x+20` / `right 20` axis, `25<36.87` / `@25<36.87` / `angle 36.87 length 25` polar, `0° = +X` CCW+).
  - Rejects ambiguous phrases or bare coordinates with line-numbered errors instead of guessing.
  - Reports closure (`Does not close: gap X = …, Y = … mm`) without forcing closure, and displays a segment preview table (number, abs X, abs Y, length, angle) above the drafted JSON.
- **2D Top `PROFILE` preview (`js/preview.js`, `index.html`, `js/ui.js`)**:
  - Larger, higher-contrast corner numbers (`22px` bold white with dark halo) offset outward along each corner's bisector so they never sit on a fillet.
  - Optional `Angles` toggle button (off by default) to display segment angles in 2D Top view.
- **Tests (`tests/run_tests.js`, `tests/browser_test.js`)**:
  - Added 6 Draft helper acceptance tests (27/27 unit tests pass; 21 existing tests unchanged) and Playwright Draft helper + `Angles` toggle checks.

## v2.6.0 (2026-12-14)
- Added `PROFILE` part type with absolute `(x, y)` corner coordinates, explicit plane selection (`Front Plane`, `Top Plane`, `Right Plane`), per-corner `fillet`/`chamfer` tangent geometry (`CreateLine` + `CreateArc`), and part-level `holes` (`{x, y, dia}`).
- Added strict `PROFILE` geometry validation (implicit closure within `0.01 mm`, segment length `>= 0.01 mm`, non-collinear area `> 1e-6`, self-intersection & overlap rejection, CCW normalization, `1 deg` angle guard, `t1 + t2 <= L - 0.01`, and `>= 1 mm` hole-to-boundary/hole-to-hole clearance).
- Added numbered 2D corner preview, 3D `THREE.Shape` extrusion preview, **Draft Profile -> Abs JSON** helper, and plane-aware bounding box, volume, mass (`1%`), feature existence, and `Sketch_Profile` constrained-status checks.
- Added acceptance tests `T1`–`T6` (including the locked 10-point `T1` preset and stepped-bracket `T6`) plus all 8 `PROFILE` rejection tests.
- Fixed `PROFILE` 2D Top SVG rendering (numbered corners, arcs, holes) and main 3D `THREE.Shape` extrusion in `js/preview.js`.

## v2.5.0 (2026-12-13)
- Fixed `Error #13: Type mismatch` in post-build self-check by typing `mp As Object`, calling `swPartDoc.GetPartBox(True)`, checking `IsArray(vBox)`, and wrapping each self-check step with `WARN` fallbacks.
- Added `Debug.Print "Material check:"` diagnostic for SolidWorks Immediate window (`Ctrl+G`) plus `""` last-resort material database fallback.
- Switched `Sketch_Base` to Smart Dimensions (`AddDimension2` on individual entities) with center-point `sgFIXED` constraints.
- Enabled `preserveDrawingBuffer: true` and white-background `beforeprint` rendering in `js/preview.js` so Print / PDF exports show the 3D part instead of a black box.

## v2.4.0 (2026-12-13)
- Removed the local SolidWorks bridge (`Run Live in SW`, `Read Active SW`, token input, and `sw_local_bridge.zip`) so the `.bas` macro generator is the single source of truth with zero local setup.
- Strengthened **Download .bas** and **Copy** as primary actions and updated **How to Run** to `Tools -> Macro -> New... (.swp) -> paste or File -> Import File... (.bas) -> F5`.
- Added browser test assertions confirming removed bridge controls are absent from the DOM.
- Added non-production SolidWorks testing notice in the UI and `README.md`.

## v2.3.0 (2026-12-13)
- Bundled Tailwind CSS and Three.js r128 locally for 100% offline operation.
- Fixed startup crash, leftover CSS fallback rules, and restored the `Offline Ready` badge.
- Added `sgFIXED` direct circle selection, 1% mass tolerance with material warning, hole-feature checks, and cut-count checks.
