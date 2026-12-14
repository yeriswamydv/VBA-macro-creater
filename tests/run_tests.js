// Standalone Node.js Regression Test Suite for SW MacroForge
// Run: node tests/run_tests.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { PRESETS } = require('../js/data.js');
const { ParserModule } = require('../js/parser.js');
const { ValidatorModule } = require('../js/validator.js');
const { VbaGeneratorModule } = require('../js/generator.js');

const tests = [
  {
    name: 'Reject plain text without dimensions ("hello")',
    fn: () => {
      const p = ParserModule.parseDesignData('hello');
      assert.strictEqual(p.ok, false);
    }
  },
  {
    name: 'Reject negative/zero dimensions (width: -50, length: 0)',
    fn: () => {
      const p = ParserModule.parseDesignData('{"width":-50,"length":0,"thickness":25}');
      assert.strictEqual(p.ok, true);
      const v = ValidatorModule.normalizeAndValidate(p.data, p.format);
      assert.strictEqual(v.ok, false);
      assert.ok(v.badFields.includes('width'));
      assert.ok(v.badFields.includes('length'));
    }
  },
  {
    name: 'Reject broken JSON syntax',
    fn: () => {
      const p = ParserModule.parseDesignData('{"width":150,"length":200');
      assert.strictEqual(p.ok, false);
      assert.strictEqual(p.format, 'JSON');
    }
  },
  {
    name: 'Reject bore >= OD on circular parts',
    fn: () => {
      const p = ParserModule.parseDesignData('{"od":100,"bore":120,"thickness":20}');
      const v = ValidatorModule.normalizeAndValidate(p.data, p.format);
      assert.strictEqual(v.ok, false);
      assert.ok(v.badFields.includes('bore'));
    }
  },
  {
    name: 'Reject impossible 500 mm holes on a 100 mm rectangular part',
    fn: () => {
      const p = ParserModule.parseDesignData('{"width":100,"length":100,"thickness":20,"holeQty":4,"holeDia":500,"holeInset":20}');
      const v = ValidatorModule.normalizeAndValidate(p.data, p.format);
      assert.strictEqual(v.ok, false);
      assert.ok(v.badFields.includes('holeDia'));
    }
  },
  {
    name: 'Reject impossible PCD holes exceeding OD on circular part',
    fn: () => {
      const p = ParserModule.parseDesignData('{"od":100,"bore":20,"thickness":15,"holes":[{"tag":"A","qty":4,"dia":12,"pcd":95}]}');
      const v = ValidatorModule.normalizeAndValidate(p.data, p.format);
      assert.strictEqual(v.ok, false);
      assert.ok(v.badFields.includes('holes'));
    }
  },
  {
    name: 'Reject pocket depth >= thickness',
    fn: () => {
      const p = ParserModule.parseDesignData('{"od":300,"bore":100,"thickness":20,"pockets":{"n":6,"rin":70,"rout":120,"depth":25,"rib":10}}');
      const v = ValidatorModule.normalizeAndValidate(p.data, p.format);
      assert.strictEqual(v.ok, false);
      assert.ok(v.badFields.includes('pockets.depth'));
    }
  },
  {
    name: 'Parse {"width":150,"length":200,"thickness":25} -> 150x200x25 RECTANGULAR',
    fn: () => {
      const p = ParserModule.parseDesignData('{"width":150,"length":200,"thickness":25}');
      const v = ValidatorModule.normalizeAndValidate(p.data, p.format);
      assert.strictEqual(v.ok, true);
      assert.strictEqual(v.spec.shape, 'RECTANGULAR');
      assert.strictEqual(v.spec.width, 150);
      assert.strictEqual(v.spec.height, 200);
      assert.strictEqual(v.spec.thk, 25);
      const code = VbaGeneratorModule.generate(v.spec, { macroType: 'part', useErr: true, useProps: true, useConvert: true, checksPassed: v.checksPassed });
      assert.ok(code.includes('(150.00 / 2#) * MM_TO_M'));
      assert.ok(code.includes('(200.00 / 2#) * MM_TO_M'));
      assert.ok(!code.includes('SelectRefPlane,'));
    }
  },
  {
    name: 'Parse "Text Style (Notes)" preset -> 240x160x14 RECTANGULAR',
    fn: () => {
      const p = ParserModule.parseDesignData(PRESETS.freestyle);
      const v = ValidatorModule.normalizeAndValidate(p.data, p.format);
      assert.strictEqual(v.ok, true);
      assert.strictEqual(v.spec.shape, 'RECTANGULAR');
      assert.strictEqual(v.spec.width, 240);
      assert.strictEqual(v.spec.height, 160);
      assert.strictEqual(v.spec.thk, 14);
      assert.strictEqual(v.warnings.some(w => w.includes('"id"')), false);
    }
  },
  {
    name: 'Ignore ambiguous "id" in JSON without treating it as bore or partNumber',
    fn: () => {
      const p = ParserModule.parseDesignData('{"od":200,"id":"PART-99","thickness":20}');
      const v = ValidatorModule.normalizeAndValidate(p.data, p.format);
      assert.strictEqual(v.ok, true);
      assert.strictEqual(v.spec.bore, 0);
      assert.strictEqual(v.spec.partNumber, 'SW-PART-001');
      assert.ok(v.warnings.some(w => w.includes('"id"')));
    }
  },
  {
    name: 'Flange JSON generates SelectRefPlane and Lightening_Pockets',
    fn: () => {
      const p = ParserModule.parseDesignData(PRESETS.flange);
      const v = ValidatorModule.normalizeAndValidate(p.data, p.format);
      assert.strictEqual(v.ok, true);
      const code = VbaGeneratorModule.generate(v.spec, { macroType: 'part', useErr: true, useProps: true, useConvert: true, checksPassed: v.checksPassed });
      assert.ok(code.includes('SelectRefPlane(swModel, 2)'));
      assert.ok(code.includes('Lightening_Pockets'));
    }
  }
  ,
  {
    name: 'Through-all FeatureCut4 uses bidirectional cut (never True, False, True)',
    fn: () => {
      for (const key of ['flange', 'plate', 'freestyle']) {
        const p = ParserModule.parseDesignData(PRESETS[key]);
        const v = ValidatorModule.normalizeAndValidate(p.data, p.format);
        assert.strictEqual(v.ok, true);
        const code = VbaGeneratorModule.generate(v.spec, { macroType: 'part', useErr: true, useProps: true, useConvert: true, checksPassed: v.checksPassed });
        assert.strictEqual(code.includes('FeatureCut4(True, False, True'), false, `Preset ${key} still has FeatureCut4(True, False, True`);
      }
    }
  }
  ,
  {
    name: 'Header carries version, self-check & expected mass lines exist, fingerprint is deterministic, and rib holes give 0 pocket warnings',
    fn: () => {
      const p = ParserModule.parseDesignData(PRESETS.flange);
      const v = ValidatorModule.normalizeAndValidate(p.data, p.format);
      assert.strictEqual(v.ok, true);
      assert.strictEqual(v.warnings.some(w => w.includes('pocket')), false);
      const fp1 = VbaGeneratorModule.getFingerprint(v.spec);
      const fp2 = VbaGeneratorModule.getFingerprint(v.spec);
      assert.strictEqual(fp1, fp2);
      const code = VbaGeneratorModule.generate(v.spec, { macroType: 'part', useErr: true, useProps: true, useConvert: true, checksPassed: v.checksPassed });
      assert.ok(code.includes('SW MacroForge v2.6.0'));
      assert.ok(code.includes('GetPartBox(True)'));
      assert.ok(code.includes('CreateMassProperty2()'));
      assert.ok(code.includes('Expected '));
      assert.ok(code.includes('segOD.Select4'));
      assert.ok(code.includes('AddDimension2'));
      assert.ok(code.includes('Dim mp As Object'));
      assert.strictEqual(code.includes('mp As SldWorks.MassProperty'), false);
      assert.ok(code.includes('swPartDoc.GetPartBox(True)'));
      assert.ok(code.includes('IsArray(vBox)'));
      assert.ok(code.includes('Debug.Print "Material check:"'));
      assert.ok(code.includes('GetDocumentTemplate(swDocumentTypes_e.swDocPART'));
      assert.ok(code.includes('No part template found. In SolidWorks go to Tools -> Options -> Default Templates and set Parts.'));
      assert.ok(code.includes('Hole Features:'));
      assert.ok(code.includes('Cut Feature Count:'));
      assert.ok(code.includes('WARN (check material)'));
    }
  }
  ,
  {
    name: 'index.html has no external http/https script or stylesheet links (100% offline ready)',
    fn: () => {
      const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
      const extScript = /<script[^>]+src=["']https?:\/\//i.test(html);
      const extLink = /<link[^>]+href=["']https?:\/\//i.test(html);
      assert.strictEqual(extScript, false, 'index.html contains external http(s) <script>');
      assert.strictEqual(extLink, false, 'index.html contains external http(s) <link>');
    }
  }
  ,
  {
    name: 'T1: Exact 10-point PROFILE -> Area 3000.00 mm2, Volume 150000 mm3, Mass 0.4215 kg (locked points)',
    fn: () => {
      const expectedPts = [[0,0],[20,15],[40,0],[60,30],[50,45],[60,75],[30,60],[0,75],[10,45],[0,30]];
      const p = ParserModule.parseDesignData(PRESETS.profile);
      assert.strictEqual(p.ok, true);
      const v = ValidatorModule.normalizeAndValidate(p.data, p.format);
      assert.strictEqual(v.ok, true, (v.errors || []).join('; '));
      assert.deepStrictEqual(v.spec.points.map(pt => [pt.x, pt.y]), expectedPts, 'T1 points modified!');
      assert.strictEqual(v.spec.profileGeom.bbox.width.toFixed(2), '60.00');
      assert.strictEqual(v.spec.profileGeom.bbox.height.toFixed(2), '75.00');
      assert.strictEqual(v.spec.profileGeom.areaMm2.toFixed(2), '3000.00');
      assert.strictEqual(v.spec.profileGeom.volumeMm3.toFixed(2), '150000.00');
      assert.strictEqual(v.spec.profileGeom.massKg.toFixed(4), '0.4215');
      const fp1 = VbaGeneratorModule.getFingerprint(v.spec);
      const fp2 = VbaGeneratorModule.getFingerprint(v.spec);
      assert.strictEqual(fp1, fp2);
      const code = VbaGeneratorModule.generate(v.spec, { macroType: 'part', useErr: true, useProps: true, useConvert: true, checksPassed: v.checksPassed });
      assert.ok(code.includes('Sketch_Profile'));
      assert.ok(code.includes('Base_Boss'));
      assert.ok(code.includes('SelectRefPlaneByName(swModel, "Front Plane")'));
      assert.strictEqual(v.spec.profileGeom.segments.length, 10);
    }
  },
  {
    name: 'T2: Rectangle 60x75 with four R5 fillets -> Area 4478.54 mm2',
    fn: () => {
      const d = { type: 'PROFILE', plane: 'Front Plane', thk: 50, points: [{x:0,y:0,fillet:5},{x:60,y:0,fillet:5},{x:60,y:75,fillet:5},{x:0,y:75,fillet:5}], holes: [] };
      const v = ValidatorModule.normalizeAndValidate(d, 'JSON');
      assert.strictEqual(v.ok, true, (v.errors || []).join('; '));
      assert.strictEqual(v.spec.profileGeom.areaMm2.toFixed(2), '4478.54');
      assert.strictEqual(v.spec.profileGeom.segments.filter(s => s.kind === 'arc').length, 4);
    }
  },
  {
    name: 'T3: Rectangle 60x75 with four 5 mm chamfers -> Area 4450.00 mm2',
    fn: () => {
      const d = { type: 'PROFILE', plane: 'Front Plane', thk: 50, points: [{x:0,y:0,chamfer:5},{x:60,y:0,chamfer:5},{x:60,y:75,chamfer:5},{x:0,y:75,chamfer:5}], holes: [] };
      const v = ValidatorModule.normalizeAndValidate(d, 'JSON');
      assert.strictEqual(v.ok, true, (v.errors || []).join('; '));
      assert.strictEqual(v.spec.profileGeom.areaMm2.toFixed(2), '4450.00');
    }
  },
  {
    name: 'T4: L-shape with R5 fillet at concave corner (30,30) -> Area 3155.37 mm2',
    fn: () => {
      const d = { type: 'PROFILE', plane: 'Front Plane', thk: 50, points: [{x:0,y:0},{x:60,y:0},{x:60,y:30},{x:30,y:30,fillet:5},{x:30,y:75},{x:0,y:75}], holes: [] };
      const v = ValidatorModule.normalizeAndValidate(d, 'JSON');
      assert.strictEqual(v.ok, true, (v.errors || []).join('; '));
      assert.strictEqual(v.spec.profileGeom.areaMm2.toFixed(2), '3155.37');
      const arc = v.spec.profileGeom.segments.find(s => s.kind === 'arc');
      assert.strictEqual(arc.dir, -1);
    }
  },
  {
    name: 'T5: Rectangle 60x75 with one Dia 10 hole -> Area 4421.46 mm2',
    fn: () => {
      const d = { type: 'PROFILE', plane: 'Front Plane', thk: 50, points: [{x:0,y:0},{x:60,y:0},{x:60,y:75},{x:0,y:75}], holes: [{x:30,y:37.5,dia:10}] };
      const v = ValidatorModule.normalizeAndValidate(d, 'JSON');
      assert.strictEqual(v.ok, true, (v.errors || []).join('; '));
      assert.strictEqual(v.spec.profileGeom.areaMm2.toFixed(2), '4421.46');
      const code = VbaGeneratorModule.generate(v.spec, { macroType: 'part', useErr: true, useProps: true, useConvert: true, checksPassed: v.checksPassed });
      assert.ok(code.includes('Holes_Profile'));
    }
  },
  {
    name: 'T6: Stepped U-bracket 10-point PROFILE -> Area 3000.00 mm2, Volume 150000 mm3, Mass 0.4215 kg',
    fn: () => {
      const d = {
        type: 'PROFILE', plane: 'Front Plane', thk: 50, density: 2.81,
        points: [{x:0,y:0},{x:60,y:0},{x:60,y:75},{x:45,y:75},{x:45,y:15},{x:30,y:15},{x:30,y:35},{x:15,y:35},{x:15,y:75},{x:0,y:75}],
        holes: []
      };
      const v = ValidatorModule.normalizeAndValidate(d, 'JSON');
      assert.strictEqual(v.ok, true, (v.errors || []).join('; '));
      assert.strictEqual(v.spec.profileGeom.areaMm2.toFixed(2), '3000.00');
      assert.strictEqual(v.spec.profileGeom.volumeMm3.toFixed(2), '150000.00');
      assert.strictEqual(v.spec.profileGeom.massKg.toFixed(4), '0.4215');
    }
  },
  {
    name: 'PROFILE Rejections: bow-tie, collinear, <3 pts, thk=0, R40 on 60x75, hole outside, duplicate pts, hole overlapping arc',
    fn: () => {
      const cases = [
        { type: 'PROFILE', thk: 50, points: [{x:0,y:0},{x:60,y:75},{x:60,y:0},{x:0,y:75}] }, // bow-tie
        { type: 'PROFILE', thk: 50, points: [{x:0,y:0},{x:30,y:0},{x:60,y:0}] }, // collinear
        { type: 'PROFILE', thk: 50, points: [{x:0,y:0},{x:60,y:0}] }, // <3 points
        { type: 'PROFILE', thk: 0, points: [{x:0,y:0},{x:60,y:0},{x:60,y:75},{x:0,y:75}] }, // thk 0
        { type: 'PROFILE', thk: 50, points: [{x:0,y:0,fillet:40},{x:60,y:0,fillet:40},{x:60,y:75},{x:0,y:75}] }, // R40 on 60x75
        { type: 'PROFILE', thk: 50, points: [{x:0,y:0},{x:60,y:0},{x:60,y:75},{x:0,y:75}], holes: [{x:80,y:40,dia:8}] }, // hole outside
        { type: 'PROFILE', thk: 50, points: [{x:0,y:0},{x:0,y:0},{x:60,y:0},{x:60,y:75}] }, // duplicate points
        { type: 'PROFILE', thk: 50, points: [{x:0,y:0,fillet:20},{x:60,y:0},{x:60,y:75},{x:0,y:75}], holes: [{x:5,y:5,dia:6}] } // hole overlapping arc
      ];
      cases.forEach((c, idx) => {
        const v = ValidatorModule.normalizeAndValidate(c, 'JSON');
        assert.strictEqual(v.ok, false, `Expected rejection case ${idx + 1} to fail`);
      });
    }
  }
];


tests.push(
  {
    name: 'Draft helper: x+20,y+15 is one diagonal move to (20,15)',
    fn: () => {
      const res = ParserModule.draftProfileFromText('x+20,y+15\nx-20,y-15');
      assert.strictEqual(res.ok, true, res.error);
      assert.strictEqual(res.profile.points.length, 3);
      assert.strictEqual(res.profile.points[1].x, 20);
      assert.strictEqual(res.profile.points[1].y, 15);
      assert.strictEqual(res.closed, true);
    }
  },
  {
    name: 'Draft helper: 25<36.87 gives (20.00, 15.00) within 0.01',
    fn: () => {
      const res = ParserModule.draftProfileFromText('25<36.87\n@25<216.87');
      assert.strictEqual(res.ok, true, res.error);
      assert.ok(Math.abs(res.profile.points[1].x - 20) < 0.01);
      assert.ok(Math.abs(res.profile.points[1].y - 15) < 0.01);
    }
  },
  {
    name: 'Draft helper: angle 135 length 30 gives move (-21.21, 21.21)',
    fn: () => {
      const res = ParserModule.draftProfileFromText('angle 135 length 30\nright 21.21');
      assert.strictEqual(res.ok, true, res.error);
      assert.ok(Math.abs(res.profile.points[1].x - (-21.21)) < 0.01);
      assert.ok(Math.abs(res.profile.points[1].y - 21.21) < 0.01);
      assert.strictEqual(res.closed, false);
      assert.ok(res.closureMessage.includes('Does not close: gap X ='));
    }
  },
  {
    name: 'Draft helper: right 60 then up 30 gives (60,0) then (60,30) and leaves open',
    fn: () => {
      const res = ParserModule.draftProfileFromText('right 60\nup 30');
      assert.strictEqual(res.ok, true, res.error);
      assert.deepStrictEqual(
        res.profile.points.map(p => [p.x, p.y]),
        [[0, 0], [60, 0], [60, 30]]
      );
      assert.strictEqual(res.closed, false);
      assert.strictEqual(res.closureMessage, 'Does not close: gap X = 60.00, Y = 30.00 mm');
    }
  },
  {
    name: 'Draft helper: ambiguous inputs rejected with line-numbered message',
    fn: () => {
      for (const bad of ['start at (0,0)\nright 20', 'take the angle to 45\nup 10', '20, 15\nup 10', 'go to 50 50\nright 10']) {
        const res = ParserModule.draftProfileFromText(bad);
        assert.strictEqual(res.ok, false, `Expected rejection for: ${bad}`);
        assert.ok(/Line \d+:/.test(res.error), `Expected Line N in error: ${res.error}`);
      }
    }
  },
  {
    name: 'Draft helper: T1 segment table matches exact lengths and angles',
    fn: () => {
      const rows = ParserModule.computeSegmentTable((typeof PRESETS.profile === "string" ? JSON.parse(PRESETS.profile) : PRESETS.profile).points, true);
      const expected = [
        [1, 25.00, 36.87],
        [2, 25.00, 323.13],
        [3, 36.06, 56.31],
        [4, 18.03, 123.69],
        [5, 31.62, 71.57],
        [6, 33.54, 206.57],
        [7, 33.54, 153.43],
        [8, 31.62, 288.43],
        [9, 18.03, 236.31],
        [10, 30.00, 270.00]
      ];
      assert.strictEqual(rows.length, expected.length);
      expected.forEach(([seg, len, ang], idx) => {
        assert.strictEqual(rows[idx].segment, seg);
        assert.strictEqual(rows[idx].length, len, `Seg ${seg} length`);
        assert.strictEqual(rows[idx].angle, ang, `Seg ${seg} angle`);
      });
    }
  }
);

let passed = 0;
for (const t of tests) {
  try {
    t.fn();
    console.log('PASS:', t.name);
    passed++;
  } catch (err) {
    console.error('FAIL:', t.name, '->', err.message);
  }
}
console.log(`\nSummary: ${passed}/${tests.length} tests passed.`);
if (passed !== tests.length) process.exit(1);
