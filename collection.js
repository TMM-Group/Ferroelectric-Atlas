'use strict';
// Only the small catalog is needed at launch. The numeric payloads and image packs
// are fetched from the same origin when a measurement is selected or exported.
const collection = {
  groups: new Map(),
  archive: [],
  external: [],
  data: new Map(),
  images: new Map(),
};
function cachedFile(store, key, decode) {
  if (!store.has(key)) {
    const pending = getData(key, true)
      .then((bytes) => decode(new Uint8Array(bytes)))
      .catch((e) => {
        if (store.get(key) === pending) store.delete(key);
        throw e;
      });
    store.set(key, pending);
  }
  return store.get(key);
}
function compressedJSON(name) {
  return cachedFile(collection.data, 'v3/' + name, (bytes) =>
    JSON.parse(fflate.strFromU8(fflate.gunzipSync(bytes))),
  );
}
async function hydrate(r) {
  if (!r.bundle || r.points || r.amplitude) return r;
  const batch = await compressedJSON(r.bundle);
  if (!Object.hasOwn(batch, r.id)) throw Error('Missing measurement ' + r.id);
  Object.assign(r, batch[r.id]);
  if (r.kind === 'loops') {
    r.stats = AtlasCore.analyze(r.points, { curatedUnipolar: r.quality === 'Unipolar' });
    if (r.excludedRows)
      r.stats.warnings.unshift(
        'Isolated spikes excluded. The JSON record retains the removed coordinates and indices.',
      );
    if (r.loopType === 'minor' || r.quality === 'Unipolar') {
      for (const k of ['prPos', 'prNeg', 'ecPos', 'ecNeg', 'imprint']) r.stats[k] = null;
      if (r.loopType === 'minor')
        r.stats.warnings.unshift(
          'Minor loop · limited field excursion. Saturation and coercivity are not established.',
        );
    }
  }
  return r;
}
function rawRecord(r) {
  const { bundle, preview, stats, ...record } = r;
  return record;
}
async function mapBytes(r, thumb = false) {
  if (!r.pack) return new Uint8Array(await getData('pfm/' + r.file, true));
  const key = 'pfm/' + (thumb ? 'thumbs.zip' : r.pack);
  const packs = collection.images;
  const payload = await cachedFile(packs, key, (b) => b);
  // Retain compressed packs only. Decompress the single requested image.
  if (!thumb) {
    while (packs.size > 5) packs.delete(packs.keys().next().value);
  }
  const data = fflate.unzipSync(payload, { filter: (file) => file.name === r.file })[r.file];
  if (!data) throw Error('Missing image ' + r.file);
  return data;
}
async function populateImage(im, r, thumb = false) {
  if (!r.pack) {
    im.src = 'data/pfm/' + r.file;
    return im.decode();
  }
  const url = URL.createObjectURL(new Blob([await mapBytes(r, thumb)], { type: 'image/png' }));
  try {
    im.src = url;
    await im.decode();
  } finally {
    URL.revokeObjectURL(url);
  }
}
function registerStudies(extension, refs) {
  collection.archive = extension.filter((r) => r.kind === 'archive');
  collection.external = refs;
  for (const r of allRecords.concat(collection.archive)) {
    const key = r.doi.toLowerCase();
    if (!collection.groups.has(key)) collection.groups.set(key, []);
    collection.groups.get(key).push(r);
  }
}
