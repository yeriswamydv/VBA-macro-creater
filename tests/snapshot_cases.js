const { PRESETS } = require('../js/data.js');
const { ParserModule } = require('../js/parser.js');
const { ValidatorModule } = require('../js/validator.js');

const FIXED_DATE = '2026-12-18';

function validateJsonObj(obj) {
  const withDate = { ...obj, date: obj.date || FIXED_DATE };
  const parsed = ParserModule.parseDesignData(JSON.stringify(withDate));
  if (!parsed.ok) throw new Error(`Parse failed: ${parsed.error}`);
  const val = ValidatorModule.normalizeAndValidate(parsed.data, parsed.format);
  if (!val.ok) throw new Error(`Validate failed: ${(val.errors || []).join(' | ')}`);
  return val;
}

function validateRaw(raw) {
  const parsed = ParserModule.parseDesignData(raw);
  if (!parsed.ok) throw new Error(`Parse failed: ${parsed.error}`);
  const val = ValidatorModule.normalizeAndValidate(parsed.data, parsed.format);
  if (!val.ok) throw new Error(`Validate failed: ${(val.errors || []).join(' | ')}`);
  val.spec.date = FIXED_DATE;
  return val;
}

function getSnapshotCases() {
  const cases = [];

  // 1. Presets
  for (const k of ['flange', 'plate', 'freestyle', 'profile']) {
    const val = validateRaw(PRESETS[k]);
    cases.push({ name: `preset_${k}`, spec: val.spec, opts: { checksPassed: val.checksPassed } });
  }

  // 2. Profile tests T1-T6
  const tProfiles = {
    profile_T1: {
      type: 'PROFILE', units: 'mm', plane: 'Front Plane', thk: 50,
      points: [{x:0,y:0},{x:20,y:15},{x:40,y:0},{x:60,y:30},{x:50,y:45},{x:60,y:75},{x:30,y:60},{x:0,y:75},{x:10,y:45},{x:0,y:30}],
      holes: []
    },
    profile_T2: {
      type: 'PROFILE', units: 'mm', plane: 'Front Plane', thk: 50,
      points: [{x:0,y:0,fillet:5},{x:60,y:0,fillet:5},{x:60,y:75,fillet:5},{x:0,y:75,fillet:5}],
      holes: []
    },
    profile_T3: {
      type: 'PROFILE', units: 'mm', plane: 'Front Plane', thk: 50,
      points: [{x:0,y:0,chamfer:5},{x:60,y:0,chamfer:5},{x:60,y:75,chamfer:5},{x:0,y:75,chamfer:5}],
      holes: []
    },
    profile_T4: {
      type: 'PROFILE', units: 'mm', plane: 'Front Plane', thk: 50,
      points: [{x:0,y:0},{x:60,y:0},{x:60,y:30},{x:30,y:30,fillet:5},{x:30,y:75},{x:0,y:75}],
      holes: []
    },
    profile_T5: {
      type: 'PROFILE', units: 'mm', plane: 'Front Plane', thk: 50,
      points: [{x:0,y:0},{x:60,y:0},{x:60,y:75},{x:0,y:75}],
      holes: [{x:30,y:37.5,dia:10}]
    },
    profile_T6: {
      type: 'PROFILE', units: 'mm', plane: 'Front Plane', thk: 50,
      points: [{x:0,y:0},{x:60,y:0},{x:60,y:75},{x:45,y:75},{x:45,y:15},{x:30,y:15},{x:30,y:35},{x:15,y:35},{x:15,y:75},{x:0,y:75}],
      holes: []
    }
  };
  for (const [name, obj] of Object.entries(tProfiles)) {
    const val = validateJsonObj(obj);
    cases.push({ name, spec: val.spec, opts: { checksPassed: val.checksPassed } });
  }

  // 3. Flange with edgeBreakChamfer: true
  {
    const flangeObj = JSON.parse(PRESETS.flange);
    flangeObj.edgeBreakChamfer = true;
    const val = validateJsonObj(flangeObj);
    cases.push({ name: 'flange_edge_break', spec: val.spec, opts: { checksPassed: val.checksPassed } });
  }

  // 4. Profile on each plane
  for (const [suffix, plane] of [['front', 'Front Plane'], ['top', 'Top Plane'], ['right', 'Right Plane']]) {
    const val = validateJsonObj({
      type: 'PROFILE', units: 'mm', plane, thk: 25,
      points: [{x:0,y:0},{x:60,y:0},{x:60,y:40},{x:0,y:40}],
      holes: []
    });
    cases.push({ name: `profile_plane_${suffix}`, spec: val.spec, opts: { checksPassed: val.checksPassed } });
  }

  // 5. Rectangular with holes, counterbore, and rectHoles
  {
    const v1 = validateJsonObj({ shape: 'RECTANGULAR', title: 'Rect_Holes', partNumber: 'RH-01', width: 150, height: 100, thk: 20, holeQty: 4, holeDia: 10, holeInset: 15 });
    cases.push({ name: 'rect_holes', spec: v1.spec, opts: { checksPassed: v1.checksPassed } });

    const v2 = validateJsonObj({ shape: 'RECTANGULAR', title: 'Rect_CB', partNumber: 'RCB-01', width: 160, height: 120, thk: 25, holeQty: 4, holeDia: 10, holeInset: 20, cbDia: 18, cbDepth: 8 });
    cases.push({ name: 'rect_counterbore', spec: v2.spec, opts: { checksPassed: v2.checksPassed } });

    const v3 = validateJsonObj({
      shape: 'RECTANGULAR', title: 'Rect_MultiHoles', partNumber: 'RMH-01', width: 200, height: 150, thk: 18,
      rectHoles: [
        { tag: 'A', qty: 4, dia: 12, inset: 20, through: true },
        { tag: 'B', qty: 2, dia: 8, inset: 35, through: false, depth: 10 }
      ]
    });
    cases.push({ name: 'rect_rectHoles', spec: v3.spec, opts: { checksPassed: v3.checksPassed } });
  }

  // 6. Circular without a bore
  {
    const val = validateJsonObj({ shape: 'CIRCULAR', title: 'Solid_Disc', partNumber: 'SD-01', od: 200, bore: 0, thk: 15, material: 'AL 6061-T6', density: 2.7 });
    cases.push({ name: 'circular_no_bore', spec: val.spec, opts: { checksPassed: val.checksPassed } });
  }

  // 7. Profile with per-corner fillets and chamfers, and with holes
  {
    const val = validateJsonObj({
      type: 'PROFILE', units: 'mm', plane: 'Front Plane', thk: 30,
      partNumber: 'PMIX-01', title: 'PROFILE_MIXED',
      points: [
        {x:0,y:0,fillet:6},
        {x:100,y:0,chamfer:8},
        {x:100,y:80,fillet:6},
        {x:0,y:80,chamfer:8}
      ],
      holes: [{x:25,y:40,dia:10},{x:75,y:40,dia:10}]
    });
    cases.push({ name: 'profile_mixed_holes', spec: val.spec, opts: { checksPassed: val.checksPassed } });
  }

  // 8. Notes of every class
  {
    const val = validateJsonObj({
      shape: 'RECTANGULAR', title: 'Notes_All', partNumber: 'NA-01', width: 120, height: 80, thk: 12,
      material: 'AL 6061-T6',
      notes: [
        'Material: AL 6061-T6',
        'Clear anodize finish, Ra 1.6',
        'Inspect flatness per ISO 2768-mK',
        'Pack individually in foam sleeve',
        'Side tab cutout 20 mm wide',
        'BREAK ALL SHARP EDGES 0.5 x 45°'
      ]
    });
    cases.push({ name: 'notes_all_classes', spec: val.spec, opts: { checksPassed: val.checksPassed } });
  }

  // 9. Option variants (on T1 profile)
  {
    const base = tProfiles.profile_T1;
    for (const [name, opts] of [
      ['opt_no_err', { useErr: false }],
      ['opt_no_props', { useProps: false }],
      ['opt_no_convert', { useConvert: false }]
    ]) {
      const val = validateJsonObj(base);
      cases.push({ name, spec: val.spec, opts: { checksPassed: val.checksPassed, ...opts } });
    }
  }

  return cases;
}

module.exports = { getSnapshotCases, FIXED_DATE };
