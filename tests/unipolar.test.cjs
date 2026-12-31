const { test } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { gunzipSync } = require('node:zlib');
const root = join(__dirname, '..', existsSync(join(__dirname, '..', 'core.js')) ? '.' : 'dist');
require(join(root, 'core.js'));
const { analyze } = globalThis.AtlasCore;
const curated = { curatedUnipolar: true };
const near = (x, expected, tol = 1e-10) =>
  assert.ok(Number.isFinite(x) && Math.abs(x - expected) <= tol, `${x} ≠ ${expected}`);

test('integrate only measured branches when a curated scan returns with a residual polarization', () => {
  for (const sign of [1, -1]) {
    const points = [
      [1, 0],
      [50, 2],
      [100, 10],
      [50, 8],
      [0.5, 3],
    ].map((p) => p.map((x) => sign * x));
    const a = analyze(points, curated);
    const input = (25.5 * 2 + 75 * 8) / 1000;
    const recovered = (75 * 2 + 25.25 * 5) / 1000;
    near(a.loss, input - recovered);
    near(a.wrec, recovered);
    near(a.eta, (100 * recovered) / input);
    for (const key of ['prPos', 'prNeg', 'ecPos', 'ecNeg', 'imprint']) assert.equal(a[key], null);
    for (const opt of [undefined, {}, { curatedUnipolar: false }, { curatedUnipolar: 'true' }]) {
      const generic = analyze(points, opt);
      for (const key of ['wrec', 'loss', 'eta']) assert.equal(generic[key], null);
    }
  }
});

test('curated storage still requires one complete, consistent unipolar charge and discharge', () => {
  for (const points of [
    [
      [0, 0],
      [50, 2],
      [100, 10],
    ],
    [
      [0, 0],
      [50, 2],
      [100, 10],
      [50, 8],
      [5, 3],
    ],
    [
      [-10, 0],
      [50, 2],
      [100, 10],
      [50, 8],
      [0, 3],
    ],
    [
      [0, 0],
      [50, 2],
      [100, 10],
      [0, 3],
    ],
    [
      [0, 0],
      [50, 2],
      [45, 2],
      [100, 10],
      [50, 8],
      [0, 3],
    ],
    [
      [0, 0],
      [50, 8],
      [100, 10],
      [50, 1],
      [0, 0],
    ],
    [
      [0, 0],
      [50, 2],
      [100, 10],
      [50, 12],
      [0, 3],
    ],
    [
      [0, 0],
      [50, 2],
      [100, 10],
      [50, 8],
      [0, 3],
      [100, 10],
      [0, 3],
    ],
  ]) {
    const a = analyze(points, curated);
    for (const key of ['wrec', 'loss', 'eta']) assert.equal(a[key], null);
    assert.ok(a.warnings.length);
  }
});

test('18 curated sweeps match the published Fig. 3b recoverable densities and efficiencies', () => {
  // Wang et al., Nat Commun 16, 1254 (2025), doi:10.1038/s41467-025-56443-3.
  // CC BY 4.0, https://creativecommons.org/licenses/by/4.0/. Extracted B and C
  // (C is the percentage series per the plotted axes and the B/D ratio).
  const refW = [
    0.323, 0.739, 1.326, 2.085, 3.08, 4.136, 5.44, 6.785, 8.162, 9.565, 11.002, 12.365, 13.851, 15.158,
    16.685, 18.097, 19.519, 20.71,
  ];
  const refEta = [
    90.91, 89.3, 88.71, 87.81, 87.67, 86.78, 86.69, 86.51, 86.72, 86.76, 86.77, 86.81, 86.77, 86.83, 86.84,
    86.9, 87, 86.25,
  ];
  const load = (file) => JSON.parse(gunzipSync(readFileSync(join(root, 'data/v3', file))));
  const index = load('index.bin');
  const batches = new Map();
  for (let i = 0; i < refW.length; i++) {
    const id = 'nc-relaxor-uni-' + (10 + 5 * i);
    const r = index.find((row) => row.id === id);
    assert.equal(r.method, 'P–E (unipolar)');
    if (!batches.has(r.bundle)) batches.set(r.bundle, load(r.bundle));
    const { points } = batches.get(r.bundle)[id];
    const a = analyze(points, curated);
    near(a.wrec, refW[i], 0.002);
    near(a.eta, refEta[i], 0.02);
    assert.equal(analyze(points).eta, null);
  }
});

test('retain all 50 Ge scans and withhold results at two inconsistent polarization peaks', () => {
  const load = (file) => JSON.parse(gunzipSync(readFileSync(join(root, 'data/v3', file))));
  const batches = new Map();
  const scans = load('index.bin').filter((r) => r.doi === '10.17632/hrvd6h32gw.1');
  assert.equal(scans.length, 50);
  const withheld = [];
  for (const r of scans) {
    if (!batches.has(r.bundle)) batches.set(r.bundle, load(r.bundle));
    const a = analyze(batches.get(r.bundle)[r.id].points, curated);
    if (a.eta == null) withheld.push(r.id);
    else assert.ok(a.eta > 0 && a.eta <= 100 && a.wrec > 0);
  }
  assert.deepEqual(withheld.sort(), ['ge-nbst-x06-t180', 'ge-nbst-x08-e108']);
});
