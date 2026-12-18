// SW MacroForge - Build Plan Tests (macroforge.buildplan/1)
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { PlanModule } = require('../js/plan.js');
const { VbaWriter } = require('../js/vba_writer.js');
const { getSnapshotCases } = require('./snapshot_cases.js');

const SNAP_DIR = path.join(__dirname, 'snapshots');
function checkMaxDecimals(obj, maxDec, pathStr = '') {
  if (typeof obj === 'number') {
    const s = String(obj);
    if (!s.includes('e') && !s.includes('E') && s.includes('.')) {
      const dec = s.split('.')[1].length;
      if (dec > maxDec) {
        throw new Error(`Number ${s} at ${pathStr} has ${dec} decimals (max ${maxDec})`);
      }
    }
    return;
  }
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => checkMaxDecimals(v, maxDec, `${pathStr}[${i}]`));
    return;
  }
  if (obj && typeof obj === 'object') {
    for (const k of Object.keys(obj)) {
      checkMaxDecimals(obj[k], maxDec, pathStr ? `${pathStr}.${k}` : k);
    }
  }
}

const FORBIDDEN_VBA_STRINGS = ['swApp', 'swModel', 'Dim ', 'Sub ', 'End If'];

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(`  ${err.message}`);
    failed++;
  }
}

const cases = getSnapshotCases();

for (const c of cases) {
  const opts = Object.assign({
    macroType: 'part',
    useErr: true,
    useProps: true,
    useConvert: true,
    useStepExport: false,
    instr: '',
    exportDir: 'C:\\Temp\\',
    multiCfgRaw: '',
    checksPassed: ['Dimensions > 0', 'Syntax Valid']
  }, c.opts || {});

  const plan = PlanModule.fromSpec(c.spec, opts);
  const planJson = JSON.stringify(plan);
  const snapPath = path.join(SNAP_DIR, `${c.name}.bas`);
  const golden = fs.readFileSync(snapPath, 'utf8');

  test(`${c.name}: valid schema, unique sequential step IDs, zero VBA strings, JSON round-trip matches snapshot`, () => {
    const val = PlanModule.validate(plan);
    assert.strictEqual(val.ok, true, `Plan validation failed: ${val.errors.join('; ')}`);

    // Unique sequential step IDs
    const ids = plan.steps.map(s => s.id);
    assert.strictEqual(new Set(ids).size, ids.length, 'Duplicate step IDs found');
    ids.forEach((id, i) => {
      assert.strictEqual(id, `s${String(i + 1).padStart(3, '0')}`, `Expected sequential id at index ${i}, got ${id}`);
    });

    // Zero VBA strings inside the data-only plan
    for (const token of FORBIDDEN_VBA_STRINGS) {
      assert.strictEqual(planJson.includes(token), false, `Forbidden VBA string "${token}" found in build plan`);
    }

    // JSON round-trip produces byte-for-byte identical VBA to the golden snapshot
    const roundTripped = JSON.parse(planJson);
    const vba = VbaWriter.write(roundTripped, opts);
    assert.strictEqual(vba, golden, `Round-tripped VBA does not match snapshot ${c.name}.bas`);

    // Determinism check (plan JSON and fingerprint identical on repeat call)
    const plan2 = PlanModule.fromSpec(c.spec, opts);
    assert.strictEqual(plan2.meta.fingerprint, plan.meta.fingerprint, 'Fingerprint is not deterministic');
    assert.strictEqual(JSON.stringify(plan2), planJson, 'Plan JSON is not deterministic');

    // All numbers rounded to at most 6 decimal places
    checkMaxDecimals(roundTripped, 6, c.name);

    // No comma decimals in JSON output numbers
    const checkGrp = plan.steps.find(s => s.op === 'check.group');
    assert.ok(checkGrp && Array.isArray(checkGrp.checks), 'Missing check.group step');
    for (const chk of checkGrp.checks) {
      if (typeof chk.expected === 'number') {
        assert.strictEqual(String(chk.expected).includes(','), false, `Comma decimal in check ${chk.id}.expected`);
      }
      if (typeof chk.tol === 'number') {
        assert.strictEqual(String(chk.tol).includes(','), false, `Comma decimal in check ${chk.id}.tol`);
      }
    }
  });
}

test('T1: 10 sketch.line steps, 1 feature.boss depth 50, expected.volumeMm3 === 150000', () => {
  const t1 = cases.find(c => c.name === 'profile_T1');
  const plan = PlanModule.fromSpec(t1.spec, t1.opts || {});
  const lines = plan.steps.filter(s => s.op === 'sketch.line');
  const bosses = plan.steps.filter(s => s.op === 'feature.boss');
  assert.strictEqual(lines.length, 10, `Expected 10 sketch.line steps, got ${lines.length}`);
  assert.strictEqual(bosses.length, 1, `Expected 1 feature.boss step, got ${bosses.length}`);
  assert.strictEqual(bosses[0].depth, 50, `Expected boss depth 50, got ${bosses[0].depth}`);
  assert.ok(Math.abs(plan.expected.volumeMm3 - 150000) < 0.01, `Expected volumeMm3 150000, got ${plan.expected.volumeMm3}`);
});

test('T2: 4 sketch.arc + 4 sketch.line, meta.profileAreaMm2 === 4478.54', () => {
  const t2 = cases.find(c => c.name === 'profile_T2');
  const plan = PlanModule.fromSpec(t2.spec, t2.opts || {});
  const arcs = plan.steps.filter(s => s.op === 'sketch.arc');
  const lines = plan.steps.filter(s => s.op === 'sketch.line');
  assert.strictEqual(arcs.length, 4, `Expected 4 sketch.arc steps, got ${arcs.length}`);
  assert.strictEqual(lines.length, 4, `Expected 4 sketch.line steps, got ${lines.length}`);
  assert.ok(Math.abs(plan.meta.profileAreaMm2 - 4478.54) < 0.01, `Expected profileAreaMm2 4478.54, got ${plan.meta.profileAreaMm2}`);
});


test('T2: arc coordinates rounded cleanly (no 5.000000000000001 noise)', () => {
  const t2 = cases.find(c => c.name === 'profile_T2');
  const plan = PlanModule.fromSpec(t2.spec, t2.opts || {});
  const firstArc = plan.steps.find(s => s.op === 'sketch.arc');
  assert.strictEqual(firstArc.y1, 5, `Expected y1 === 5, got ${firstArc.y1}`);
  assert.strictEqual(firstArc.x2, 5, `Expected x2 === 5, got ${firstArc.x2}`);
});

test('Sketch constraints and Smart Dimensions are explicit in plan', () => {
  const t1 = PlanModule.fromSpec(cases.find(c => c.name === 'profile_T1').spec, {});
  const t1End = t1.steps.find(s => s.op === 'sketch.end');
  assert.strictEqual(t1End.fixAll, true);
  assert.strictEqual(t1End.constraint, 'sgFIXED');

  const flange = PlanModule.fromSpec(cases.find(c => c.name === 'preset_flange').spec, {});
  const od = flange.steps.find(s => s.op === 'sketch.circle' && s.tag === 'OD');
  assert.strictEqual(od.fixCenter, true);
  assert.strictEqual(od.centerConstraint, 'sgFIXED');
  assert.strictEqual(od.addDimension, true);
  assert.ok(od.dimPos && typeof od.dimPos.x === 'number' && typeof od.dimPos.y === 'number');

  const plate = PlanModule.fromSpec(cases.find(c => c.name === 'preset_plate').spec, {});
  const rect = plate.steps.find(s => s.op === 'sketch.centerRect');
  assert.ok(Array.isArray(rect.dimensions) && rect.dimensions.length === 2, 'Expected 2 explicit Smart Dimensions on centerRect');
  const plateEnd = plate.steps.find(s => s.op === 'sketch.end');
  assert.strictEqual(plateEnd.fixAll, true);
  assert.strictEqual(plateEnd.constraint, 'sgFIXED');
});

test('Run-order validation: chamfer before cut is rejected and flange_edge_break dependsOn all cuts', () => {
  const feb = cases.find(c => c.name === 'flange_edge_break');
  const plan = PlanModule.fromSpec(feb.spec, feb.opts || {});
  const eb = plan.steps.find(s => s.op === 'feature.chamferEdgeBreak');
  const cutIds = plan.steps.filter(s => s.op === 'feature.cutBlind' || s.op === 'feature.cutThrough').map(s => s.id);
  assert.ok(eb && cutIds.length > 0, 'Expected chamfer and cuts in flange_edge_break');
  assert.deepStrictEqual(eb.dependsOn, cutIds, 'Expected chamfer dependsOn to list all cut step IDs');

  // Move chamfer before the last cut and verify validate() rejects it
  const broken = JSON.parse(JSON.stringify(plan));
  const ebIdx = broken.steps.findIndex(s => s.op === 'feature.chamferEdgeBreak');
  const [ebStep] = broken.steps.splice(ebIdx, 1);
  const firstCutIdx = broken.steps.findIndex(s => s.op === 'feature.cutBlind' || s.op === 'feature.cutThrough');
  broken.steps.splice(firstCutIdx, 0, ebStep);
  const res = PlanModule.validate(broken);
  assert.strictEqual(res.ok, false, 'Expected validate() to reject chamfer before cut');
  assert.ok(res.errors.some(e => e.includes('chamferEdgeBreak')), `Expected chamfer run-order error, got: ${res.errors.join('; ')}`);
});

console.log(`\nPlan tests: ${passed}/${passed + failed} passed (${failed} failed).`);
if (failed > 0) process.exit(1);
