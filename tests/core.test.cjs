const { test } = require('node:test');
const assert = require('node:assert/strict');
require(
  require('node:fs').existsSync(require('node:path').join(__dirname, '..', 'core.js'))
    ? '../core.js'
    : '../dist/core.js',
);
const { analyze, segment, parseTable } = globalThis.AtlasCore;
function near(actual, expected, tol = 1e-9) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tol, `${actual} ≠ ${expected}`);
}

const bipolar = [
  [-100, -20],
  [20, -20],
  [20, 20],
  [100, 20],
  [-20, 20],
  [-20, -20],
  [-100, -20],
];
test('rectangular bipolar loop and conversion to J/cm³', () => {
  const out = analyze(bipolar);
  near(out.prPos, 20);
  near(out.prNeg, -20);
  near(out.ecPos, 20);
  near(out.ecNeg, -20);
  near(out.imprint, 0);
  near(out.loss, 1.6);
  near(out.pMax, 20);
  assert.equal(out.eta, null);
  assert.equal(out.wrec, null);
});
test('biased, reversed cycle, started on an axis', () => {
  const out = analyze(
    [
      [0, -4],
      [30, -4],
      [30, 4],
      [100, 4],
      [0, 4],
      [-10, 4],
      [-10, -4],
      [-100, -4],
      [0, -4],
    ].reverse(),
  );
  near(out.prPos, 4);
  near(out.prNeg, -4);
  near(out.ecPos, 30);
  near(out.ecNeg, -10);
  near(out.imprint, 10);
  near(out.loss, 0.32);
});
test('linear interpolation at both axes', () => {
  const out = analyze([
    [-100, -20],
    [-50, -20],
    [50, 10],
    [100, 20],
    [50, 20],
    [-50, -10],
    [-100, -20],
  ]);
  near(out.prPos, 5);
  near(out.prNeg, -5);
  near(out.ecPos, 100 / 6);
  near(out.ecNeg, -100 / 6);
});
test('negative and positive unipolar storage density, rotated acquisition', () => {
  for (const sign of [1, -1]) {
    const points = [
      [0, 3],
      [50, 5],
      [100, 13],
      [50, 11],
      [0, 3],
    ].map((p) => p.map((x) => x * sign));
    for (let i = 0; i < 4; i++) {
      const out = analyze([...points.slice(i), ...points.slice(1, i + 1)]);
      near(out.loss, 0.3);
      near(out.wrec, 0.35);
      near(out.eta, (100 * 0.35) / 0.65);
      assert.equal(out.ecPos, null);
      assert.equal(out.ecNeg, null);
    }
  }
});
test('no energy metrics for interrupted scans or consecutive cycles', () => {
  for (const p of [
    bipolar.slice(0, 4),
    bipolar.concat(bipolar),
    [
      [0, 0],
      [100, 10],
      [0, 5],
    ],
  ]) {
    const out = analyze(p);
    for (const key of ['loss', 'wrec', 'eta']) assert.equal(out[key], null);
    assert.ok(out.warnings.length);
  }
});
test('repeated crossings and zero plateaus are ambiguous', () => {
  for (const pair of [
    [
      [0, 5],
      [5, -2],
    ],
    [
      [0, 0],
      [5, 0],
    ],
  ]) {
    const out = analyze([[-100, -20], ...pair, [20, 20], [100, 20], [-20, 20], [-20, -20], [-100, -20]]);
    assert.equal(out.ecPos, null);
    assert.equal(out.imprint, null);
    assert.ok(out.warnings.length);
  }
});
test('a reverse trace must not create >100% efficiency', () => {
  const out = analyze([
    [0, 3],
    [50, 11],
    [100, 13],
    [50, 5],
    [0, 3],
  ]);
  assert.equal(out.eta, null);
  assert.equal(out.wrec, null);
});
test('reject invalid numerical input without coercing missing cells to zero', () => {
  for (const invalid of [
    [],
    [
      [0, null],
      [1, 2],
    ],
    [
      [1, NaN],
      [1, 2],
    ],
  ])
    assert.throws(() => analyze(invalid));
});
test('bright islands, perimeter excluding image exterior, scale conversion', () => {
  const g = Uint8Array.from([255, 0, 0, 0, 255, 0, 0, 0, 0]);
  const o = segment(g, 3, 3, { widthUm: 6 });
  assert.equal(o.count, 2);
  near(o.fraction, 200 / 9);
  near(o.wallDensity, 6 / 18);
  near(o.meanDiameter, 4 / Math.sqrt(Math.PI));
  assert.deepEqual(Array.from(o.mask), [1, 0, 0, 0, 1, 0, 0, 0, 0]);
  assert.deepEqual(Array.from(o.edges), Array.from(o.mask));
});
test('discard isolated pixels, preserve larger area, missing width yields pixel units', () => {
  const g = Uint8Array.from([245, 0, 0, 0, 205, 250, 0, 0, 0]);
  const out = segment(g, 3, 3, { threshold: 200, minArea: 2 });
  assert.equal(out.count, 1);
  near(out.fraction, 200 / 9);
  near(out.wallDensity, 5 / 9);
  near(out.meanDiameter, 2 * Math.sqrt(2 / Math.PI));
  assert.equal(out.mask[0], 0);
});
test('uniform image warning and no invented component', () => {
  const out = segment(new Uint8Array(4).fill(20), 2, 2, { threshold: null });
  assert.equal(out.count, 0);
  assert.equal(out.meanDiameter, null);
  near(out.wallDensity, 0);
  assert.ok(out.warnings.length);
});
test('multicolumn tabular input with metadata, units, missing values and scientific notation', () => {
  const table = parseTable(
    '\ufeffInstrument,123\r\nTest report\r\nTime (s),"P (µC/cm²)","E (kV/cm)"\r\n0,1.0,−1.2E+2\r\n1,,0\r\n2,2,100',
  );
  assert.equal(table.xIndex, 2);
  assert.equal(table.yIndex, 1);
  assert.equal(table.rows.length, 3);
  near(table.rows[0][2], -120);
  assert.ok(Number.isNaN(table.rows[1][1]));
});
test('unit labels in whitespace-delimited headers', () => {
  const table = parseTable('Time (s) Electric Field (kV/cm) Polarization (uC/cm2)\n0 -5 -8\n1 10 20');
  assert.equal(table.xIndex, 1);
  assert.equal(table.yIndex, 2);
  assert.deepEqual(table.rows, [
    [0, -5, -8],
    [1, 10, 20],
  ]);
});
test('tab-separated, headerless and decimal comma formats', () => {
  for (const input of ['E\tP\n0\t1\n1\t2', '0 1\n1 2', 'E;P\n0,0;1,0\n1,0;2,0']) {
    const table = parseTable(input);
    assert.deepEqual(table.rows, [
      [0, 1],
      [1, 2],
    ]);
    assert.equal(table.xIndex, 0);
    assert.equal(table.yIndex, 1);
  }
  assert.throws(() => parseTable('no numeric data'));
});
test('exclude a numeric preamble and combine two-line unit headers', () => {
  const table = parseTable('Acquisition date\n2026,12,31\nTime,E,P\ns,kV/cm,µC/cm²\n0,10,20\n1,20,30');
  assert.deepEqual(table.rows, [
    [0, 10, 20],
    [1, 20, 30],
  ]);
  assert.equal(table.xIndex, 1);
  assert.equal(table.yIndex, 2);
  assert.ok(table.headers[1].includes('kV/cm'));
});
test('space-separated decimal comma records are unambiguous', () => {
  const table = parseTable('E P\n1,5 2,4\n2,0 3,5');
  assert.deepEqual(table.rows, [
    [1.5, 2.4],
    [2, 3.5],
  ]);
});
test('two distinct samples do not determine unipolar efficiency', () => {
  const out = analyze([
    [0, 0],
    [20, 10],
    [0, 0],
  ]);
  assert.equal(out.wrec, null);
  assert.equal(out.eta, null);
});
