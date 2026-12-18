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
      assert.ok(code.includes('SW MacroForge v2.7.0'));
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

tests.push(
  {
    name: 'v2.7.0: Per-plane envelope mapping (ex, ey, ez) and GetPartBox order',
    fn: () => {
      const base = { type: 'PROFILE', units: 'mm', thk: 50, points: [{x:0,y:0},{x:60,y:0},{x:60,y:75},{x:0,y:75}], holes: [] };
      const fVal = ValidatorModule.normalizeAndValidate({ ...base, plane: 'Front Plane' }, 'JSON');
      const tVal = ValidatorModule.normalizeAndValidate({ ...base, plane: 'Top Plane' }, 'JSON');
      const rVal = ValidatorModule.normalizeAndValidate({ ...base, plane: 'Right Plane' }, 'JSON');
      assert.strictEqual(fVal.ok && tVal.ok && rVal.ok, true);

      const fEnv = VbaGeneratorModule.getExpectedEnvelope(fVal.spec);
      assert.deepStrictEqual([fEnv.ex, fEnv.ey, fEnv.ez], [60, 75, 50]);
      const tEnv = VbaGeneratorModule.getExpectedEnvelope(tVal.spec);
      assert.deepStrictEqual([tEnv.ex, tEnv.ey, tEnv.ez], [60, 50, 75]);
      const rEnv = VbaGeneratorModule.getExpectedEnvelope(rVal.spec);
      assert.deepStrictEqual([rEnv.ex, rEnv.ey, rEnv.ez], [50, 75, 60]);

      const code = VbaGeneratorModule.generate(fVal.spec);
      assert.ok(code.includes('by = Abs(vBox(4) - vBox(1)) * 1000#'), 'by must use vBox(4) - vBox(1)');
      assert.ok(code.includes('bz = Abs(vBox(5) - vBox(2)) * 1000#'), 'bz must use vBox(5) - vBox(2)');
    }
  },
  {
    name: 'v2.7.0: Macro emits report.json, report.html, 4 statuses, and notBuilt list',
    fn: () => {
      const specWithNotes = ValidatorModule.normalizeAndValidate({
        title: 'sheet metal',
        width: 206,
        height: 120,
        thk: 3,
        fillet: 6,
        shape: 'RECTANGULAR',
        notes: ['FRONT VIEW - Top hole Dia 50', 'TOP VIEW - 4xR20']
      }, 'JSON');
      assert.strictEqual(specWithNotes.ok, true);
      const nb = VbaGeneratorModule.getNotBuiltItems(specWithNotes.spec);
      assert.strictEqual(nb.length, 3);
      const code = VbaGeneratorModule.generate(specWithNotes.spec);
      assert.ok(code.includes('_report.json'));
      assert.ok(code.includes('_report.html'));
      assert.ok(code.includes('""notBuilt"": ['));
      assert.ok(code.includes('NOT BUILT: 3 item(s) ignored'));
      assert.ok(code.includes('"PASS"'));
      assert.ok(code.includes('"FAIL"'));
      assert.ok(code.includes('"WARN"'));
      assert.ok(code.includes('"NOT CHECKED"'));
    }
  },
);

tests.push(
  {
    name: 'v2.7.0: VBA lint check across all presets and T1-T6',
    fn: () => {
      function lintVba(code, label) {
        const lines = code.split(/\r?\n/);
        let ifDepth = 0;
        let selDepth = 0;
        let procName = null;
        let declared = new Set();

        lines.forEach((rawLine, idx) => {
          const lineNo = idx + 1;
          const trimmed = rawLine.trim();
          if (!trimmed || trimmed.startsWith("'")) return;

          // Strip inline comments outside quotes for structure checks
          let inQ = false;
          let quoteCount = 0;
          let codeOnly = '';
          for (let i = 0; i < rawLine.length; i++) {
            const ch = rawLine[i];
            if (ch === '"') {
              quoteCount++;
              inQ = !inQ;
              codeOnly += ch;
            } else if (ch === "'" && !inQ) {
              break;
            } else {
              codeOnly += ch;
            }
          }

          // 1. Odd number of quotes
          assert.strictEqual(quoteCount % 2, 0, `[${label}:${lineNo}] Odd number of quotes: ${trimmed}`);

          const c = codeOnly.trim();
          // Track procedure boundaries for duplicate Dim checks
          if (/^(?:Private\s+|Public\s+)?(?:Sub|Function)\s+(\w+)/i.test(c)) {
            procName = RegExp.$1;
            declared = new Set();
          } else if (/^End\s+(?:Sub|Function)\b/i.test(c)) {
            procName = null;
            declared = new Set();
          }

          // 2. Duplicate Dim in same procedure (ignore lines with multiple ':' statements except scanning each segment)
          const stmts = c.split(/:\s*(?=(?:[^"]*"[^"]*")*[^"]*$)/);
          for (const st of stmts) {
            const stTrim = st.trim();
            // Single-line If ... Then ... ElseIf check
            if (/^If\b.*\bThen\b.+\bElseIf\b/i.test(stTrim)) {
              assert.fail(`[${label}:${lineNo}] Single-line If...Then...ElseIf is invalid VBA: ${stTrim}`);
            }

            // Balanced If / End If
            if (/^If\b.*\bThen$/i.test(stTrim)) {
              ifDepth++;
            } else if (/^End\s+If\b/i.test(stTrim)) {
              ifDepth--;
              assert.ok(ifDepth >= 0, `[${label}:${lineNo}] Unexpected End If`);
            }

            // Balanced Select Case / End Select
            if (/^Select\s+Case\b/i.test(stTrim)) {
              selDepth++;
            } else if (/^End\s+Select\b/i.test(stTrim)) {
              selDepth--;
              assert.ok(selDepth >= 0, `[${label}:${lineNo}] Unexpected End Select`);
            }

            // Duplicate Dim declarations within a procedure
            if (procName && /^Dim\s+/i.test(stTrim)) {
              const declBody = stTrim.replace(/^Dim\s+/i, '');
              declBody.split(',').forEach(part => {
                const m = part.trim().match(/^([A-Za-z_]\w*)\b/);
                if (m) {
                  const v = m[1].toLowerCase();
                  assert.ok(!declared.has(v), `[${label}:${lineNo}] Duplicate Dim "${m[1]}" in ${procName}`);
                  declared.add(v);
                }
              });
            }
          }
        });

        assert.strictEqual(ifDepth, 0, `[${label}] Unbalanced If/End If (depth=${ifDepth})`);
        assert.strictEqual(selDepth, 0, `[${label}] Unbalanced Select Case/End Select (depth=${selDepth})`);
      }

      const cases = [];
      for (const [k, raw] of Object.entries(PRESETS)) {
        const parsed = ParserModule.parseDesignData(raw);
        assert.strictEqual(parsed.ok, true, `Preset ${k} failed parse`);
        const val = ValidatorModule.normalizeAndValidate(parsed.data, parsed.format);
        assert.strictEqual(val.ok, true, `Preset ${k} failed validate`);
        cases.push([`PRESET:${k}`, val.spec]);
      }

      const extraProfiles = [
        ['T2', { type: 'PROFILE', units: 'mm', plane: 'Front Plane', thk: 50, points: [{x:0,y:0,fillet:5},{x:60,y:0,fillet:5},{x:60,y:75,fillet:5},{x:0,y:75,fillet:5}], holes: [] }],
        ['T3', { type: 'PROFILE', units: 'mm', plane: 'Front Plane', thk: 50, points: [{x:0,y:0,chamfer:5},{x:60,y:0,chamfer:5},{x:60,y:75,chamfer:5},{x:0,y:75,chamfer:5}], holes: [] }],
        ['T4', { type: 'PROFILE', units: 'mm', plane: 'Front Plane', thk: 50, points: [{x:0,y:0},{x:60,y:0},{x:60,y:30},{x:30,y:30,fillet:5},{x:30,y:75},{x:0,y:75}], holes: [] }],
        ['T5', { type: 'PROFILE', units: 'mm', plane: 'Front Plane', thk: 50, points: [{x:0,y:0},{x:60,y:0},{x:60,y:75},{x:0,y:75}], holes: [{x:30,y:37.5,dia:10}] }],
        ['T6', { type: 'PROFILE', units: 'mm', plane: 'Front Plane', thk: 50, points: [{x:0,y:0},{x:60,y:0},{x:60,y:75},{x:45,y:75},{x:45,y:15},{x:30,y:15},{x:30,y:35},{x:15,y:35},{x:15,y:75},{x:0,y:75}], holes: [] }]
      ];
      for (const [label, obj] of extraProfiles) {
        const val = ValidatorModule.normalizeAndValidate(obj, 'JSON');
        assert.strictEqual(val.ok, true, `${label} failed validate`);
        cases.push([label, val.spec]);
      }

      cases.forEach(([label, spec]) => {
        const code = VbaGeneratorModule.generate(spec);
        lintVba(code, label);
        assert.ok(code.includes('yyyy-mm-dd\\Thh:nn:ss'), `[${label}] Missing escaped T in timestamp format`);
        assert.ok(code.includes('.NOTCHECKED{'), `[${label}] Missing .NOTCHECKED CSS class`);
      });
    }
  },
);

tests.push(
  {
    name: 'v2.7.0: Note classification separates feature NOT BUILT from documentedNotModelled',
    fn: () => {
      const val = ValidatorModule.normalizeAndValidate({
        title: 'classified notes test',
        width: 100,
        height: 80,
        thk: 10,
        material: 'AL 6061-T6',
        shape: 'RECTANGULAR',
        notes: [
          'Material: AL 6061-T6',
          'Clear anodize finish, Ra 1.6',
          'Inspect flatness per ISO 2768-mK',
          'Pack individually in foam sleeve',
          'Side tab cutout 20 mm wide'
        ]
      }, 'JSON');
      assert.strictEqual(val.ok, true);
      const cats = VbaGeneratorModule.categorizeNotes(val.spec);
      assert.deepStrictEqual(cats.covered, ['Material: AL 6061-T6']);
      assert.deepStrictEqual(cats.finish, ['Clear anodize finish, Ra 1.6']);
      assert.deepStrictEqual(cats.inspection, ['Inspect flatness per ISO 2768-mK']);
      assert.deepStrictEqual(cats.general, ['Pack individually in foam sleeve']);
      assert.deepStrictEqual(cats.feature, ['Side tab cutout 20 mm wide']);

      const nb = VbaGeneratorModule.getNotBuiltItems(val.spec);
      assert.deepStrictEqual(nb, ['Side tab cutout 20 mm wide']);
      const doc = VbaGeneratorModule.getDocumentedNotModelled(val.spec);
      assert.strictEqual(doc.length, 3);

      const code = VbaGeneratorModule.generate(val.spec);
      assert.ok(code.includes('"FinishNotes"'));
      assert.ok(code.includes('"InspectionNotes"'));
      assert.ok(code.includes('"GeneralNotes"'));
      assert.ok(code.includes('""documentedNotModelled"": ['));
      assert.ok(code.includes('NOT BUILT: 1 item(s) ignored'));
    }
  },
  {
    name: 'v2.7.0: Edge-break chamfer passes through Parser -> Validator -> Generator with body edge selection & feature check',
    fn: () => {
      const flangeObj = JSON.parse(PRESETS.flange);
      flangeObj.edgeBreakChamfer = true;
      flangeObj.notes = [...(flangeObj.notes || []), 'BREAK ALL SHARP EDGES 0.5 x 45°'];

      const parsed = ParserModule.parseDesignData(JSON.stringify(flangeObj));
      assert.strictEqual(parsed.ok, true);
      const val = ValidatorModule.normalizeAndValidate(parsed.data, parsed.format);
      assert.strictEqual(val.ok, true);
      assert.deepStrictEqual(val.spec.edgeBreakChamfer, { size: 0.5, angle: 45 });

      const code = VbaGeneratorModule.generate(val.spec);
      assert.ok(code.includes('GetBodies2(swBodyType_e.swSolidBody, True)'));
      assert.ok(code.includes('GetEdges'));
      assert.ok(code.includes('Select4(True, Nothing)'));
      assert.ok(code.includes('InsertFeatureChamfer(4, 1, 0.5000# * MM_TO_M, (45.00# * PI / 180#)'));
      assert.ok(code.includes('EdgeBreak_Chamfer'));
      assert.ok(code.includes('IsSuppressed'));
      assert.ok(code.includes('features.edgeBreakChamfer'));

      // Covered when edgeBreakChamfer is enabled
      const catsOn = VbaGeneratorModule.categorizeNotes(val.spec);
      assert.ok(catsOn.covered.some(n => /BREAK ALL SHARP EDGES/i.test(n)));
      assert.ok(!catsOn.feature.some(n => /BREAK ALL SHARP EDGES/i.test(n)));

      // Reported as NOT BUILT (feature) when edgeBreakChamfer is absent
      const flangeOff = JSON.parse(PRESETS.flange);
      flangeOff.notes = [...(flangeOff.notes || []), 'BREAK ALL SHARP EDGES 0.5 x 45°'];
      const valOff = ValidatorModule.normalizeAndValidate(flangeOff, 'JSON');
      assert.strictEqual(valOff.ok, true);
      const catsOff = VbaGeneratorModule.categorizeNotes(valOff.spec);
      assert.ok(catsOff.feature.some(n => /BREAK ALL SHARP EDGES/i.test(n)));
    }
  },
);

tests.push(
  {
    name: 'v2.7.0: edgeBreakChamfer rejects negative, zero, bad angle, and oversized chamfers',
    fn: () => {
      const flangeBase = JSON.parse(PRESETS.flange);
      const badCases = [
        ['negative size', -1, /must be a number > 0/],
        ['zero size', 0, /must be a number > 0/],
        ['string value', 'bad', /must be true, false, a positive number/],
        ['angle 0', { size: 0.5, angle: 0 }, /between 0° and 90°/],
        ['angle 90', { size: 0.5, angle: 90 }, /between 0° and 90°/],
        ['oversized 50 mm', 50, /exceeds max allowed/],
        ['exceeds pocket floor/rib limit (10 mm)', 10, /exceeds max allowed/]
      ];
      for (const [label, ebVal, pat] of badCases) {
        const obj = { ...flangeBase, edgeBreakChamfer: ebVal };
        const res = ValidatorModule.normalizeAndValidate(obj, 'JSON');
        assert.strictEqual(res.ok, false, `Expected rejection for ${label}`);
        assert.ok(res.errors.some(e => pat.test(e)), `Expected ${pat} for ${label}, got: ${res.errors.join(' | ')}`);
      }
      // Small valid chamfer (0.5 mm) still passes
      const okObj = { ...flangeBase, edgeBreakChamfer: 0.5 };
      const okRes = ValidatorModule.normalizeAndValidate(okObj, 'JSON');
      assert.strictEqual(okRes.ok, true, okRes.errors && okRes.errors.join(' | '));
    }
  },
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
