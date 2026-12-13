# Changelog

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
