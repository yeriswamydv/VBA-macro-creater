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
      assert.ok(code.includes('SW MacroForge v2.5.0'));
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
];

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
