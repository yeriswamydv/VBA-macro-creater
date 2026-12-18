const fs = require('fs');
const path = require('path');
const { VbaGeneratorModule } = require('../js/generator.js');
const { getSnapshotCases } = require('./snapshot_cases.js');

const snapDir = path.join(__dirname, 'snapshots');
const update = process.env.UPDATE_SNAPSHOTS === '1';

if (update) {
  fs.mkdirSync(snapDir, { recursive: true });
}

const cases = getSnapshotCases();
let passed = 0;
let failed = 0;

for (const c of cases) {
  const actual = VbaGeneratorModule.generate(c.spec, c.opts);
  const filePath = path.join(snapDir, `${c.name}.bas`);

  if (update) {
    fs.writeFileSync(filePath, actual, 'utf8');
    console.log(`UPDATED: ${c.name}.bas (${actual.split('\n').length} lines)`);
    passed++;
    continue;
  }

  if (!fs.existsSync(filePath)) {
    console.error(`FAIL: Missing snapshot ${c.name}.bas (run UPDATE_SNAPSHOTS=1 node tests/snapshot_test.js)`);
    failed++;
    continue;
  }

  const expected = fs.readFileSync(filePath, 'utf8');
  if (actual === expected) {
    console.log(`PASS: ${c.name}.bas`);
    passed++;
  } else {
    const aLines = actual.split(/\r?\n/);
    const eLines = expected.split(/\r?\n/);
    const maxLen = Math.max(aLines.length, eLines.length);
    let diffLine = -1;
    for (let i = 0; i < maxLen; i++) {
      if (aLines[i] !== eLines[i]) {
        diffLine = i + 1;
        break;
      }
    }
    console.error(`FAIL: ${c.name}.bas differs at line ${diffLine}:`);
    console.error(`  expected: ${JSON.stringify(eLines[diffLine - 1])}`);
    console.error(`  actual  : ${JSON.stringify(aLines[diffLine - 1])}`);
    failed++;
  }
}

console.log(`\nSnapshots: ${passed}/${cases.length} passed (${failed} failed).`);
if (failed > 0) process.exit(1);
