// Encode numeric measurements as lossless grayscale PNG. The smaller, quantized
// previews must never be used as analysis inputs.
import { readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
const word = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};
function chunk(t, b) {
  const data = Buffer.concat([Buffer.from(t), b]);
  return Buffer.concat([word(b.length), data, word(crc32(data))]);
}
function png(w, h, a) {
  const rows = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) a.copy(rows, y * (w + 1) + 1, y * w, y * w + w);
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([word(w), word(h), Buffer.from([8, 0, 0, 0, 0])])),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const folder = process.argv[2];
for (const r of JSON.parse(readFileSync(folder + '/info.json'))) {
  const { file, width: w, height: h } = r;
  const arr = readFileSync(folder + '/' + file + '.bin');
  if (arr.length !== w * h) throw Error(file);
  writeFileSync(folder + '/' + file, png(w, h, arr));
  const sc = Math.min(1, 58 / Math.max(w, h)),
    u = Math.round(sc * w),
    v = Math.round(sc * h);
  const preview = Buffer.alloc(u * v);
  for (let y = 0; y < v; y++)
    for (let x = 0; x < u; x++) {
      const i = Math.floor(((y + 0.5) * h) / v) * w + Math.floor(((x + 0.5) * w) / u);
      preview[y * u + x] = Math.round(arr[i] / 36) * 36;
    }
  writeFileSync(folder + '/s-' + file, png(u, v, preview));
}
