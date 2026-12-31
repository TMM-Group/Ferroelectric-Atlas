const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { inflateSync } = require('node:zlib');
require('../core.js');
require('../segmentation.js');
const { run } = globalThis.PfmAnalysis;
const u8 = (...x) => Uint8Array.from(x);
const f32 = (...x) => Float32Array.from(x);
function close(a, b, tol = 1e-6) {
  assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol, a + ' ≠ ' + b);
}
function physical(values, options = {}) {
  return run(new Uint8Array(values.length), values.length, 1, {
    method: 'physics',
    minArea: 1,
    phase: Float32Array.from(values),
    ...options,
  });
}

test('Otsu and manual thresholds preserve the original measurement conventions', () => {
  const g = u8(10, 10, 180, 200, 205, 5);
  for (const threshold of [null, 180]) {
    const options = { method: threshold === null ? 'otsu' : 'manual', threshold, widthUm: 3.2, minArea: 1 };
    const stats = run(g, 3, 2, options);
    assert.deepEqual({ ...stats, ...AtlasCore.segment(g, 3, 2, options) }, stats);
    assert.equal(stats.confidence, null);
    assert.equal(stats.validCount, 6);
  }
});

test('adaptive local mean matches direct clipped neighborhoods, including single rows', () => {
  for (const [w, h] of [
    [7, 5],
    [3, 1],
    [1, 7],
  ]) {
    const gray = Uint8Array.from({ length: w * h }, (_, i) => (i * i * 71 + 3 * i) % 256);
    for (const radius of [1, 3, 8])
      for (const offset of [0, 10, -2.5]) {
        const s = run(gray, w, h, { method: 'adaptive', radius, offset, minArea: 1 });
        for (let i = 0; i < w * h; i++) {
          const region = gray.filter(
            (_, j) =>
              Math.abs((i % w) - (j % w)) <= radius &&
              Math.abs(Math.floor(i / w) - Math.floor(j / w)) <= radius,
          );
          const mean = region.reduce((x, y) => x + y, 0) / region.length;
          assert.equal(s.mask[i], Number(gray[i] > mean - offset));
        }
        assert.equal(s.threshold, null);
      }
  }
});

test('Gaussian Mixture fits imbalanced populations and rejects a uniform field', () => {
  const g = u8(3, 5, 4, 4, 3, 5, 4, 4, 252, 250);
  const s = run(g, 5, 2, { method: 'gmm', minArea: 1 });
  close(s.gmm.means[0], 4);
  close(s.gmm.means[1], 251);
  close(s.gmm.weights[1], 0.2);
  assert.ok(s.threshold > 5 && s.threshold < 250);
  close(s.fraction, 20);
  assert.throws(() => run(u8(2, 2), 2, 1, { method: 'gmm' }), /distinct/);
  const flat = new Uint8Array(50).fill(1, 5);
  assert.throws(() => run(flat, 5, 10, { method: 'gmm' }), /one dominant class/);
});

test('phase is periodic, reference is amplitude weighted, manual +180° swaps labels', () => {
  const a = physical([0, 45, 180], { amplitude: f32(1, 2, 1) });
  const b = physical([-360, 405, -180], { amplitude: f32(1, 2, 1) });
  close(a.ref, 22.5);
  close(a.strength, Math.SQRT1_2);
  assert.deepEqual(a.mask, u8(0, 0, 1));
  assert.deepEqual(a.mask, b.mask);
  assert.deepEqual(a.excluded, b.excluded);
  assert.deepEqual(physical([0, 45, 180], { ref: 202.5 }).mask, u8(1, 1, 0));
  assert.equal(physical([90, -90, 270]).ref, -90);
});

test('valid-pixel denominator and interfaces exclude low signal, zero signal and quadrature', () => {
  const options = { ref: 0, widthUm: 12, amplitude: f32(2, 2, 0.01, 2, 2, 0), minConfidence: 0.05 };
  const s = physical([0, 180, 180, 180, 90, 180], options);
  assert.deepEqual(s.excluded, u8(0, 0, 1, 0, 1, 1));
  assert.deepEqual(s.mask, u8(0, 1, 0, 1, 0, 0));
  assert.deepEqual(s.edges, u8(0, 1, 0, 0, 0, 0));
  close(s.confidence[2], (0.01 * 6) / 8.01);
  assert.equal(s.validCount, 3);
  assert.equal(s.count, 2);
  close(s.fraction, 200 / 3);
  close(s.wallDensity, 1 / 6);
  const empty = physical([90, 270], { ref: 0 });
  assert.equal(empty.validCount, 0);
  assert.equal(empty.fraction, null);
  assert.equal(empty.wallDensity, null);
  assert.ok(empty.warnings.length);
});

test('weak axes warn, vanishing auto axis asks for manual reference, phase-only warns', () => {
  assert.ok(physical([0, 88]).warnings.some((w) => /Weak/.test(w)));
  assert.throws(() => physical([0, 90]), /reference manually/);
  assert.ok(physical([0, 90], { ref: 15 }).warnings.some((w) => /Phase only/.test(w)));
  assert.throws(() => physical([0, 90], { amplitude: f32(0, 0) }), /no usable/);
});

test('finite Float32 extreme amplitudes, signed phase and malformed channels', () => {
  const s = physical([-10, -190, -190], { amplitude: f32(3e38, 3e38, 1e-40), minConfidence: 0.01 });
  close(s.ref, -10);
  assert.deepEqual(s.mask, u8(0, 1, 0));
  assert.deepEqual(s.excluded, u8(0, 0, 1));
  assert.throws(() => physical([0, 90], { amplitude: f32(-1, 1) }), /nonnegative/);
  assert.throws(() => physical([0, NaN]), /finite phase/);
  assert.throws(() => physical([0, 90], { amplitude: f32(1) }), /same pixel grid/);
  assert.throws(() => physical([0, 90], { ref: Infinity }), /finite reference/);
  for (const options of [
    { widthUm: 0 },
    { widthUm: 1e-300 },
    { widthUm: 1e300 },
    { minArea: 0 },
    { minConfidence: 1.1 },
    { method: 'adaptive', radius: 0 },
    { method: 'manual', threshold: 256 },
    { method: 'unknown' },
  ])
    assert.throws(() => physical([0, 180], options));
});

test('AI uses score and ensemble disagreement, leaves input buffers unchanged', () => {
  const g = u8(0, 0, 0, 0),
    prob = f32(0.5, 0.7, 0.9, 0.92);
  const options = { method: 'unet', minArea: 1, prob, cutoff: 0.7 };
  const s = run(g, 2, 2, options);
  assert.deepEqual(s.mask, u8(0, 1, 1, 1));
  close(s.confidence[1], 0.4);
  const ensemble = run(g, 2, 2, {
    ...options,
    method: 'reshed',
    spread: f32(0, 0, 0.45, 0.1),
    minConfidence: 0.2,
  });
  assert.deepEqual(ensemble.excluded, u8(1, 0, 1, 0));
  assert.deepEqual(ensemble.mask, u8(0, 1, 0, 1));
  close(ensemble.confidence[3], 0.84 * 0.8);
  assert.deepEqual(prob, f32(0.5, 0.7, 0.9, 0.92));
  assert.throws(() => run(g, 2, 2, { ...options, prob: f32(0, 0, 0, -1) }), /scores/);
  assert.throws(() => run(g, 2, 2, { ...options, spread: f32(0, 0, 0, NaN) }), /spread/);
});

// The built-in extractor emits one IDAT chunk with filter 0 for every 8-bit row.
function mixedChannel(name) {
  const meta = require('../data/pfm/index.json').images.find((x) => x.id === 'mixed-' + name);
  const png = readFileSync(join(__dirname, '../data/pfm', meta.file));
  assert.equal(png.toString('ascii', 37, 41), 'IDAT');
  const data = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)));
  const gray = Uint8Array.from(
    { length: meta.width * meta.height },
    (_, i) => data[1 + i + Math.floor(i / meta.width)],
  );
  const values = Float32Array.from(gray, (v) => meta.min + (v / 255) * (meta.max - meta.min));
  return { gray, values };
}
test('reproduce displayed PZT data at the built-in PNG precision and rewrap without label changes', () => {
  const { gray, values: phase } = mixedChannel('phase');
  const { values: amplitude } = mixedChannel('amplitude');
  const opts = { method: 'physics', phase, amplitude, minArea: 16, widthUm: 2 };
  const a = run(gray, 512, 512, opts);
  const b = run(gray, 512, 512, { ...opts, phase: phase.map((v) => (v + 360) % 360) });
  assert.equal(a.count, 37);
  close(a.fraction, 26.509476);
  close(a.ref, 24.24297, 0.0001);
  assert.deepEqual(a.mask, b.mask);
  const c = run(gray, 512, 512, { ...opts, minConfidence: 0.1 });
  assert.equal(c.count, 26);
  close(c.fraction, 27.211923);
});
