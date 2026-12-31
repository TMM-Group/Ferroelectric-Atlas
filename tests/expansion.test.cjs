const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { gunzipSync, inflateSync } = require('node:zlib');
const { unzipSync } = require('../vendor/fflate.js');

const read = (...parts) => readFileSync(join(__dirname, '..', 'data', ...parts));
const unpack = (name) => JSON.parse(gunzipSync(read('v3', name)));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const records = unpack('index.bin');
const maps = records.filter((r) => r.kind === 'maps');

test('expansion record IDs coexist with existing datasets and carry explicit provenance', () => {
  assert.equal(records.length, 2263);
  assert.equal(records.filter((r) => r.kind === 'pr').length, 14);
  assert.ok(records.every((r) => !['auriv-8-0', 'auriv-8-2'].includes(r.id)));
  const old = ['loops', 'voltage', 'current', 'spectra'].flatMap((name) => JSON.parse(read(name + '.json')));
  const pfm = JSON.parse(read('pfm', 'index.json'));
  const ids = new Set([...old, ...pfm.images, pfm.spectra].map((r) => r.id));
  const licenses = new Map([
    ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'],
    ['CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/'],
  ]);
  for (const r of records) {
    assert.ok(r.id && !ids.has(r.id), 'Duplicate or missing ID ' + r.id);
    ids.add(r.id);
    assert.match(r.doi, /^10\.\d{4,9}\/\S+$/, r.id);
    for (const key of [
      'kind',
      'source',
      'material',
      'title',
      'citation',
      'method',
      'description',
      'provenance',
    ]) {
      assert.ok(typeof r[key] === 'string' && r[key].trim(), r.id + ' ' + key);
    }
    assert.ok(Number.isInteger(r.year), r.id);
    for (const url of [r.url, r.originalUrl]) assert.equal(new URL(url).protocol, 'https:', r.id);
    assert.ok(licenses.has(r.license), r.id);
    assert.equal(r.licenseUrl, licenses.get(r.license), r.id);
  }
});

test('all curve bundles resolve to finite ordered pairs and match manifest counts', () => {
  const curves = records.filter((r) => r.kind !== 'maps');
  const seen = new Map();
  for (const name of new Set(curves.map((r) => r.bundle))) {
    assert.match(name, /^[a-z0-9-]+\.bin$/);
    const bundle = unpack(name);
    const group = curves.filter((r) => r.bundle === name);
    assert.deepEqual(Object.keys(bundle).sort(), group.map((r) => r.id).sort(), name);
    for (const r of group) {
      const data = bundle[r.id];
      const keys = r.kind === 'spec' ? ['amplitude', 'phase'] : ['points'];
      for (const key of keys) {
        const series = data[key];
        // Spectra can have independently sampled phase and amplitude sweeps.
        assert.ok(Array.isArray(series) && series.length >= 2, r.id + ' ' + key);
        if (key !== 'phase') assert.equal(series.length, r.pointCount, r.id);
        assert.ok(
          series.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)),
          r.id,
        );
      }
      const fingerprint = sha256(JSON.stringify([r.doi, r.kind, ...keys.map((key) => data[key])]));
      assert.ok(!seen.has(fingerprint), 'Duplicate series ' + seen.get(fingerprint) + ' and ' + r.id);
      seen.set(fingerprint, r.id);
    }
  }
});

function validatePng(bytes, name) {
  const png = Buffer.from(bytes);
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', name);
  const w = png.readUInt32BE(16);
  const h = png.readUInt32BE(20);
  assert.ok(w && h, name);
  assert.equal(png[24], 8, name);
  assert.equal(png[25], 0, name);
  // The Atlas grayscale encoder emits one non-interlaced IDAT chunk.
  assert.equal(png.toString('ascii', 37, 41), 'IDAT', name);
  const pixels = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)));
  assert.equal(pixels.length, h * (w + 1), name);
  return [w, h];
}

test('full PFM maps and previews decode with the production ZIP library and match metadata', () => {
  assert.equal(maps.length, 769);
  const previews = unzipSync(read('pfm', 'thumbs.zip'));
  assert.deepEqual(Object.keys(previews).sort(), maps.map((r) => r.file).sort());
  const hashes = new Set();
  const grids = new Map();
  for (const name of new Set(maps.map((r) => r.pack))) {
    assert.match(name, /^pfm-atlas-\d+\.zip$/);
    const pack = unzipSync(read('pfm', name));
    const group = maps.filter((r) => r.pack === name);
    assert.deepEqual(Object.keys(pack).sort(), group.map((r) => r.file).sort());
    for (const r of group) {
      assert.equal(r.file, r.id + '.png');
      assert.match(r.inputSha256, /^[a-f0-9]{64}$/);
      assert.equal(sha256(pack[r.file]), r.sha256, r.id);
      assert.ok(!hashes.has(r.sha256), r.id);
      hashes.add(r.sha256);
      assert.deepEqual(validatePng(pack[r.file], r.file), [r.width, r.height]);
      assert.ok(Math.max(...validatePng(previews[r.file], r.file)) <= 58, r.id);
      assert.ok(r.widthNm === null || (Number.isFinite(r.widthNm) && r.widthNm > 0), r.id);
      assert.ok(Number.isFinite(r.min) && Number.isFinite(r.max) && r.min < r.max, r.id);
      const grid = [r.width, r.height, r.widthNm];
      if (grids.has(r.group)) assert.deepEqual(grids.get(r.group), grid, r.id);
      grids.set(r.group, grid);
      if (r.channel === 'phase') assert.equal(r.unit, '°', r.id);
      if (r.channel === 'contrast') {
        assert.equal(r.unit, 'norm.', r.id);
        assert.equal(r.widthNm, null, r.id);
      }
    }
  }
});

test('release counts, DOI coverage and all author acknowledgments stay in sync', () => {
  const old = ['loops', 'voltage', 'current', 'spectra'].flatMap((name) => JSON.parse(read(name + '.json')));
  const pfm = JSON.parse(read('pfm', 'index.json'));
  const src = JSON.parse(read('v3', 'sources.json'));
  const main = new Set(
    [...old, ...records.filter((x) => x.kind !== 'archive'), pfm].map((x) => x.doi.toLowerCase()),
  );
  const archive = new Set(records.filter((x) => x.kind === 'archive').map((x) => x.doi.toLowerCase()));
  assert.equal(main.size, 34);
  assert.equal(archive.size, 55);
  const catalog = new Set(src.map((r) => r.doi.toLowerCase()));
  assert.equal(catalog.size, 121);
  assert.equal(src.length, catalog.size);
  const bib = readFileSync(join(__dirname, '..', 'references.bib'), 'utf8').toLowerCase();
  for (const doi of [...main, ...archive]) {
    assert.ok(catalog.has(doi), doi);
    assert.ok(bib.includes('doi = {' + doi + '}'), doi);
  }
  for (const ref of src) {
    assert.ok(ref.year && ref.authors && ref.title && ref.license && ref.url.startsWith('https://'), ref.doi);
  }
  assert.equal(
    src.filter((r) => !main.has(r.doi.toLowerCase()) && !archive.has(r.doi.toLowerCase())).length,
    32,
  );
  const traces = records.filter((x) => x.kind === 'loops');
  assert.equal(traces.filter((x) => x.quality === 'Unipolar').length, 68);
  assert.equal(traces.filter((x) => x.loopType === 'minor').length, 25);
  assert.equal(
    traces.reduce((n, r) => n + r.pointCount, 0) +
      JSON.parse(read('loops.json')).reduce((n, r) => n + r.points.length, 0),
    340946,
  );
  assert.equal(traces.flatMap((r) => r.excludedRows || []).length, 5);
  for (const r of traces.filter((r) => r.excludedRows)) {
    assert.equal(r.excludedRows.length + r.pointCount, 5000);
    assert.ok(
      r.excludedRows.every((p) => Number.isInteger(p.index) && Math.abs(p.polarizationMicroCcm2) > 1000),
    );
  }
});
