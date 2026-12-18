# Build Plan Specification (`macroforge.buildplan/1`)

The Build Plan is a data-only intermediate representation sitting between the validated part spec (`js/validator.js`) and the VBA writer (`js/vba_writer.js`). It contains **no VBA code or SolidWorks API syntax**, so it can also feed future executors (for example, a C# SolidWorks add-in or standalone console runner).

```
spec (validated) ──▶ PlanModule.fromSpec(spec, opts) ──▶ build plan (JSON) ──▶ VbaWriter.write(plan, opts) ──▶ .bas
```

## Top-Level Structure

```json
{
  "schema": "macroforge.buildplan/1",
  "meta": { ... },
  "steps": [ { "id": "s001", "op": "...", "label": "...", ... } ],
  "expected": {
    "envelope": { "x": 60, "y": 75, "z": 50, "tol": 0.05 },
    "volumeMm3": 150000,
    "massKg": 0.4215,
    "massTol": 0.0042,
    "features": ["Base_Boss"],
    "holeFeatures": [],
    "cutCount": 0
  },
  "notBuilt": [],
  "documented": { "finish": [], "inspection": [], "general": [] }
}
```

- `schema`: Always `"macroforge.buildplan/1"`.
- `meta`: Part identity, `generatorVersion` (`"2.7.0"` to preserve byte-for-byte VBA snapshots in v2.7.1), `fingerprint` (FNV-1a 8-hex), `material`, `density`, `units` (`"mm"`), `shape`, `plane`, dimensions, `filletSpec`/`chamferSpec`/`shellSpec`, `exportPdf`/`exportDxf`, `profileAreaMm2` (for `PROFILE`), and `checksPassed`.
- `steps`: Ordered list of steps with unique sequential IDs (`s001`, `s002`, ...), `op`, `label`, op-specific parameters, and optional `dependsOn` arrays referencing strictly earlier step IDs.
- `expected`: Precomputed bounding-box envelope, volume (`PROFILE`), mass + tolerance, feature names, hole feature names, and minimum cut count.
- `notBuilt`: Feature notes and comments not automatically modelled.
- `documented`: Non-geometry notes grouped into `finish`, `inspection`, and `general`.
- **Numeric Precision**: All numeric fields in the serialized plan are rounded to at most **6 decimal places** (with `-0` normalized to `0`), eliminating floating-point noise such as `5.000000000000001`.

## Op Types

| Op | Purpose | Key Fields |
| --- | --- | --- |
| `doc.newPart` | Create a new part document from the default template | — |
| `doc.setUnitsMMGS` | Set document unit system to MMGS | — |
| `doc.suppressDimPrompt` | Temporarily disable interactive dimension input dialog | — |
| `eq.add` | Add a reference equation | `name`, `value` |
| `prop.add` | Set a custom property | `name`, `value` |
| `material.assign` | Assign part material with database fallbacks | `name`, `displayName`, `databases[]` |
| `plane.select` | Select a reference plane | `name`, `byIndex`, `index`, `errorCode` |
| `sketch.begin` | Open a sketch (optionally `addToDb: true`) | `name`, `addToDb` |
| `sketch.line` | Add a 2D line segment (mm) | `x1`, `y1`, `x2`, `y2` |
| `sketch.arc` | Add a 2D circular arc segment (mm) | `cx`, `cy`, `x1`, `y1`, `x2`, `y2`, `dir` (`1` CCW / `-1` CW) |
| `sketch.circle` | Add a 2D circle (mm) with explicit center constraint & dimension placement | `tag`, `cx`, `cy`, `r`, `dia`, `fixCenter`, `centerConstraint` (`"sgFIXED"`), `addDimension`, `dimOffsetFactor`, `dimPos` (`{ x, y, z }`) |
| `sketch.centerRect` | Add a centered 2D rectangle (mm) with explicit Smart Dimensions | `cx`, `cy`, `hw`, `hh`, `width`, `height`, `dimensions[]` (`{ target, x, y, z, factor }`) |
| `sketch.end` | Close the active sketch and optionally fix entities | `name`, `fixAll`, `constraint` (`"sgFIXED"` or `null`), |
| `feature.boss` | Extrude base boss along plane normal | `name`, `depth`, `reverse`, `planeName`, `dependsOn` |
| `feature.cutBlind` | Create a blind cut (`annularPockets`, `pcdHoles`, `counterboreHoles`) | `name`, `kind`, `depth`, geometry fields, `errorCode`, `dependsOn` |
| `feature.cutThrough` | Create a through-all cut (`Holes_Profile`, `pcdHoles`, `rectHoles`, `cornerHoles`) | `name`, `bothDirections`, geometry fields, `errorCode`, `dependsOn` |
| `feature.chamferEdgeBreak` | Select solid body edges and apply an edge-break chamfer | `name`, `size`, `angle`, `edges` (`"all"`), `dependsOn` |
| `view.rebuild` | Force rebuild of the part document | `dependsOn` |
| `view.zoomFit` | Zoom viewport to fit model | `dependsOn` |
| `check.group` | Post-build verification checks | `checks[]`, `dependsOn` |

## Sketch Dimensioning & Constraints

Nothing related to base sketch dimensioning or fixing is hardcoded inside the writer:
- **`PROFILE`**: `sketch.end` carries `fixAll: true, constraint: "sgFIXED"`. No Smart Dimensions are added.
- **`CIRCULAR`**: Each `sketch.circle` step carries `fixCenter: true, centerConstraint: "sgFIXED"`, `addDimension: true`, `dimOffsetFactor` (`0.45` for OD, `-0.45` for Bore), and `dimPos` (`{ x, y, z }`). `sketch.end` carries `fixAll: false, constraint: null`.
- **`RECTANGULAR`**: `sketch.centerRect` carries `dimensions` (`width` at `(0, height * 0.6, 0)` and `height` at `(width * 0.6, 0, 0)`), and `sketch.end` carries `fixAll: true, constraint: "sgFIXED"`.

## Run-Order Dependencies

Every plan enforces these invariants both via explicit `dependsOn` arrays on feature/view/check steps and inside `PlanModule.validate(plan)`:

1. **Document setup**: `doc.newPart` → `doc.setUnitsMMGS` → `doc.suppressDimPrompt` (first, in order).
2. **Equations & properties**: `eq.add` precedes `sketch.begin`; `prop.add` precedes `material.assign` (when `useProps` is enabled).
3. **Base geometry**: `plane.select` → `sketch.begin` → (1+ sketch primitives) → `sketch.end` → `feature.boss` (`feature.boss.dependsOn` references `sketch.end`).
4. **Cuts**: Every `feature.cutBlind` and `feature.cutThrough` follows `feature.boss` (`dependsOn` references `feature.boss`), each preceded by its `plane.select`.
5. **Edge-break chamfer**: `feature.chamferEdgeBreak` (if present) **must follow `feature.boss` and all cuts** (`dependsOn` lists all cut step IDs, or `feature.boss` when there are no cuts), and must precede `view.rebuild`.
6. **Finalization**: `view.rebuild` → `view.zoomFit` → `check.group` (last, in order).
7. **Referential integrity**: Every ID in `dependsOn` must exist in `steps` and appear at a strictly lower index.

## Material Mapping & Fallback Order

`material.assign` provides `databases` in exact priority order. An executor tries each database until `GetMaterialPropertyName2("Default", dbOut)` returns a non-empty string:

1. `"SolidWorks Materials"`
2. `"SOLIDWORKS Materials.sldmat"`
3. `""` (last-resort empty database name)

If all three fail, `materialAssigned` is `false` (which triggers a `WARN` on material and downgrades a mass mismatch from `FAIL` to `WARN`).

| Spec Material Substring (uppercased) | SolidWorks Material Name |
| --- | --- |
| `7075` | `7075-T6 (SS)` |
| `6061` | `6061-T6 (SS)` |
| `316` | `AISI 316` |
| `304` | `AISI 304` |
| `TI-6AL` or `TITANIUM` | `Ti-6Al-4V` |
| `CARBON` or `STEEL` | `Plain Carbon Steel` |
| *(fallback)* | `6061-T6 (SS)` |

## Check Specification

An executor must run all checks in `check.group` (plus the implicit material and `notBuilt` checks below) and emit `*_report.json` with the same fields and semantics.

| Check ID | Expected Value | Tolerance | Unit | `PASS` | `FAIL` | `WARN` | `NOT CHECKED` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `envelope.x` | `expected.envelope.x` (axis-mapped for `plane`) | `0.05` (`PROFILE`) / `1.0` (std) | `mm` | `|meas - exp| <= tol` | `|meas - exp| > tol` | `GetPartBox(True)` errors or returns non-array | — |
| `envelope.y` | `expected.envelope.y` | same | `mm` | same | same | same | — |
| `envelope.z` | `expected.envelope.z` | same | `mm` | same | same | same | — |
| `volume` *(`PROFILE` only)* | `profileGeom.volumeMm3` (1 dec) | `max(10, exp * 0.01)` (1 dec) | `mm3` | `|meas - exp| <= tol` | `|meas - exp| > tol` | — | — |
| `mass` | `expected.massKg` (4 dec `PROFILE` / 2 dec std) | `max(0.002, exp * 0.01)` (`PROFILE`) / `max(0.05, exp * 0.01)` (std) | `kg` | `|meas - exp| <= tol` | `|meas - exp| > tol` AND `matAssigned == true` | `|meas - exp| > tol` AND `matAssigned == false` | `CreateMassProperty2()` fails or returns `Nothing` |
| `features.holes` *(when `holeFeatures.length > 0`)* | `expected.holeFeatures.length` | `0` | `count` | `found == exp` | `found != exp` | — | — |
| `features.cuts` | `expected.cutCount` | `0` | `count` | `cutFeatCount >= exp` | `cutFeatCount < exp` | — | — |
| `features.baseBoss` *(`PROFILE` only)* | `1` | `0` | `bool` | `FeatureByName("Base_Boss")` exists | missing | — | — |
| `sketchState` *(`PROFILE` only, metadata)* | `"Fully Defined"` | — | `state` | Informational: maps `GetConstrainedStatus()` (`0`→`Fully Defined`, `1`→`Under Defined`, `2`→`Over Defined`, else `Unknown`) | — | — | default `"NOT CHECKED"` |
| `features.edgeBreakChamfer` *(when chamfer step present)* | `1` | `0` | `bool` | Feature `EdgeBreak_Chamfer` exists AND not suppressed | Missing OR `IsSuppressed == true` | — | `edgeBreakSelCount == 0` |
| *(implicit)* `material` | — | — | — | `matAssigned == true` (no row; increments no counter) | — | `matAssigned == false` (`warnCnt += 1`) | — |
| *(implicit)* `notBuilt` | `0` | — | — | `notBuilt.length == 0` | — | `notBuilt.length > 0` (`warnCnt += 1`) | — |

### Plane → Bounding Box Axis Mapping

SolidWorks `GetPartBox(True)` returns `(minX, minY, minZ, maxX, maxY, maxZ)` in meters:
- `bx = |vBox(3) - vBox(0)| * 1000`, `by = |vBox(4) - vBox(1)| * 1000`, `bz = |vBox(5) - vBox(2)| * 1000`.
- `Top Plane`: `(x, y, z) = (expWidthOrOD, thk, expHeightOrOD)`
- `Right Plane`: `(x, y, z) = (thk, expHeight, expWidth)`
- `Front Plane`: `(x, y, z) = (expWidth, expHeight, thk)`

### Verdict Precedence

```
If failCnt > 0      -> "FAIL"
ElseIf warnCnt > 0  -> "WARN"
ElseIf ncCnt > 0    -> "NOT CHECKED"
Else                -> "PASS"
```

### Parity Target (`report.json`)

The C# executor should emit `*_report.json` with:
- `tool`, `version`, `fingerprint`, `swVersion`, `units` (`"mm"`), `timestamp` (ISO-8601 `yyyy-mm-ddThh:nn:ss`), `spec` (`type`, `plane`, `thk`, `partNumber`, `title`), `checks[]` (`id`, `expected`, `measured`, `tol`, `unit`, `status`), `sketchState`, `notBuilt[]`, `documentedNotModelled[]`, `materialAssigned`, and `verdict`.

## Determinism & Verification

- `PlanModule.validate(plan)` verifies `schema`, `meta`, non-empty sequential `steps`, run-order invariants, `dependsOn` referential integrity, `expected.envelope`, `notBuilt`, and `documented`.
- Repeated calls with the same `spec` and `opts` produce identical JSON and `fingerprint`.
- `tests/snapshot_test.js` guarantees byte-for-byte parity between `v2.7.0` goldens and `VbaWriter.write(PlanModule.fromSpec(spec, opts), opts)` across 23 cases.
- `tests/plan_test.js` verifies schema validity, sequential IDs, zero VBA strings, 6-decimal rounding, explicit sketch constraints/dimensions, run-order dependencies (including chamfer after all cuts), JSON round-trip parity, determinism, and `T1`/`T2` invariants.
