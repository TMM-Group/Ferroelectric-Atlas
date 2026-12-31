const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../ai.js');
const fixture = require('../scripts/models/fixture.json');
const { compile, forward, predict } = globalThis.AtlasCNN;
const bundles = { unet: require('../models/unet.json'), reshed: require('../models/reshednet.json') };

function close(a, b, tolerance = 1e-5) {
  assert.ok(Number.isFinite(a) && Math.abs(a - b) < tolerance, a + ' vs ' + b);
}

for (const [model, bundle] of Object.entries(bundles)) {
  test(model + ' shipped predictions agree with independent PyTorch output for each member', () => {
    const { models, task } = bundle;
    assert.equal(models.length, model === 'unet' ? 1 : 3);
    assert.equal(new Set(models.map((m) => m.seed)).size, models.length);
    for (let k = 0; k < models.length; k++) {
      const output = forward(compile(models[k]), Float32Array.from(fixture.input), 16, 16);
      assert.equal(output.length, 256);
      for (let i = 0; i < output.length; i++) close(output[i], fixture[task][k][i]);
    }
  });

  test(model + ' tiles agree with full-frame reference, including seams, crop and ensemble SD', () => {
    const width = 265,
      height = 39;
    const gray = Uint8Array.from({ length: width * height }, (_, i) => (i * 149 + (i >> 4)) % 256);
    const progress = [];
    const result = predict(bundle, { model, gray, width, height }, (p) => progress.push(p));
    assert.equal(progress.at(-1), 1);
    assert.ok(progress.length > 1 && progress.every((p, i) => p > (progress[i - 1] || 0)));
    assert.equal(result.prob.length, gray.length);
    assert.equal(result.spread === null, model === 'unet');
    const sorted = gray.slice().sort();
    const lo = sorted[Math.floor(0.02 * (gray.length - 1))];
    const hi = sorted[Math.ceil(0.98 * (gray.length - 1))];
    assert.equal(result.low, lo);
    assert.equal(result.high, hi);

    // 32-pixel border, slightly larger than the 24 used by the tiled runtime.
    const w = 332,
      h = 104;
    const reflect = (v, n) => (v < 0 ? -v : v >= n ? 2 * n - 2 - v : v);
    const input = Float32Array.from({ length: w * h }, (_, i) => {
      const x = reflect((i % w) - 32, width);
      const y = reflect(Math.floor(i / w) - 32, height);
      return Math.max(0, Math.min(1, (gray[x + width * y] - lo) / (hi - lo)));
    });
    const members = bundle.models.map((m) => forward(compile(m), input, w, h));
    for (let i = 0; i < gray.length; i++) {
      const j = (32 + Math.floor(i / width)) * w + 32 + (i % width);
      const mean = members.reduce((sum, m) => sum + m[j], 0) / members.length;
      close(result.prob[i], mean);
      if (result.spread) {
        const variance = members.reduce((sum, m) => sum + (m[j] - mean) ** 2, 0) / members.length;
        close(result.spread[i], Math.sqrt(variance));
      }
    }
  });
}

test('invalid assets or lack of signal fail explicitly, isolated contrast in narrow maps remains usable', () => {
  const args = { model: 'unet', gray: new Uint8Array(201), width: 1, height: 201 };
  assert.throws(() => predict(bundles.unet, args), /contrast/);
  args.gray[15] = 44;
  assert.throws(() => predict(bundles.unet, { ...args, width: 2 }), /grayscale/);
  assert.throws(() => predict(bundles.reshed, args), /model/);
  assert.throws(
    () => predict({ ...bundles.unet, models: [{ layers: [{ op: 'conv', inputs: [0] }] }] }, args),
    /model/,
  );
  const out = predict(bundles.unet, args);
  assert.equal(out.high, 44);
  assert.ok(out.prob.every((v) => Number.isFinite(v) && v >= 0 && v <= 1));
});

test('U-Net recognizes bright stripes while ResHedNet scores the interfaces', () => {
  const width = 128,
    height = 64;
  const gray = Uint8ClampedArray.from({ length: width * height }, (_, i) => (i % 64 < 32 ? 30 : 211));
  const args = { gray, width, height };
  const region = predict(bundles.unet, { ...args, model: 'unet' }).prob;
  const walls = predict(bundles.reshed, { ...args, model: 'reshed' }).prob;
  for (let y = 12; y < height - 12; y++) {
    const row = y * width;
    for (const x of [16, 48, 80, 112]) {
      assert.ok(x % 64 < 32 ? region[row + x] < 0.1 : region[row + x] > 0.9);
      assert.ok(walls[row + x] < 0.1);
    }
    for (const x of [32, 64, 96]) assert.ok(Math.max(walls[row + x - 1], walls[row + x]) > 0.5);
  }
});
