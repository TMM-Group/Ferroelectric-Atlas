/* Local scan import. Raw matrices retain numeric channels for phase projection. */
'use strict';
const pfmFormats = '.png,.jpg,.jpeg,.webp,.bmp,.csv,.tsv,.txt,.dat';
function checkGridSize(w, h) {
  if (!w || !h || w * h > 8388608 || Math.max(w, h) > 8192)
    throw Error('Use a grid of at most 8 megapixels and 8,192 pixels on either side.');
}
function parseGrid(text) {
  const lines = text
    .replace(/^\uFEFF/, '')
    .replace(/^[\r\n]+|[\r\n]+$/g, '')
    .split(/\r\n?|\n/);
  if (lines.length < 2 || lines.length > 8192)
    throw Error('Use a matrix with 2 to 8,192 rows and no headers.');
  let width = 0,
    min = Infinity,
    max = -Infinity,
    values;
  const sep = lines[0].includes(',') ? ',' : lines[0].includes('\t') ? '\t' : /\s+/;
  for (let y = 0; y < lines.length; y++) {
    const row = (sep === '\t' ? lines[y] : lines[y].trim()).split(sep);
    if (!y) {
      width = row.length;
      checkGridSize(width, lines.length);
      if (width < 2) throw Error('Provide at least two columns.');
      values = new Float32Array(width * lines.length);
    }
    if (row.length !== width) throw Error('Unequal column count in row ' + (y + 1) + '.');
    for (let x = 0; x < width; x++) {
      const value = Math.fround(Number(row[x]));
      if (!row[x].trim() || !Number.isFinite(value))
        throw Error('Expected a finite number in row ' + (y + 1) + ', column ' + (x + 1) + '.');
      min = Math.min(min, value);
      max = Math.max(max, value);
      values[y * width + x] = value;
    }
  }
  const gray = Uint8Array.from(values, (v) => Math.round((255 * (v - min)) / (max - min || 1)));
  return { values, gray, min, max, width, height: lines.length };
}
async function readPFMFile(file) {
  if (file.size > 24 * 1024 * 1024) throw Error('Each file must be 24 MB or smaller.');
  if (/\.(csv|tsv|txt|dat)$/i.test(file.name)) return parseGrid(await file.text());
  if (!/\.(png|jpe?g|bmp|webp)$/i.test(file.name)) throw Error('Select a grayscale image or numeric matrix.');
  const bmp = await createImageBitmap(file);
  try {
    checkGridSize(bmp.width, bmp.height);
    return { width: bmp.width, height: bmp.height, gray: getGray(bmp), min: 0, max: 255 };
  } finally {
    bmp.close();
  }
}
function addPFMRecord(record) {
  ownImages.unshift(record);
  route('pfm/' + record.id);
}
function importPFM() {
  uploader(
    pfmFormats,
    'Import a PFM map',
    'Grayscale PNG, JPG, WebP, BMP or a numeric CSV, TSV, TXT or DAT matrix',
    async (file) => {
      const phase = $('#fileKind').value === 'phase',
        input = $('#uploadFile');
      const data = await readPFMFile(file);
      if (!dialog.open || input !== $('#uploadFile')) return;
      const r = {
        ...data,
        local: true,
        id: uid(),
        title: file.name,
        material: 'Local image',
        source: 'Local import',
        unit: data.values ? 'a.u.' : 'gray',
        channel: 'image',
        description: data.values
          ? 'Values from a headerless matrix. Contrast modes use the linearly scaled display image.'
          : '8-bit luminance. Use an unannotated image with square pixels.',
      };
      if (phase) configurePhase(r);
      else addPFMRecord(r);
    },
  );
  $('.upload', dialog).insertAdjacentHTML(
    'beforebegin',
    `<div class="pfm-kind"><label for="fileKind">Data type</label>${drop('fileKind', 'Data type', option('image', 'Image contrast', 'image') + option('phase', 'Phase + optional amplitude'))}</div>`,
  );
  $('.upload', dialog).insertAdjacentHTML(
    'afterend',
    '<p class="file-note">Choose phase for calibrated data in degrees. Use aligned grids without labels, axes or scale bars. Matrices must contain one finite value per pixel, with no headers.</p>',
  );
}
function configurePhase(r) {
  modal(
    'Calibrate phase',
    `<div class="phase-form">
    <strong>${esc(r.title)} · ${r.width} × ${r.height} px</strong>
    ${
      r.values
        ? '<p>Matrix values are interpreted in degrees. Convert radians to degrees before import.</p>'
        : `<p>Enter the phase at each grayscale endpoint. Use a linear monochrome scale. Pseudocolor images cannot be calibrated here.</p>
    <div class="formgrid"><label>Black (°)<input type="number" step="any" id="phaseBlack" placeholder="e.g. −90" value="${r.channel === 'phase' ? r.min : ''}"></label><label>White (°)<input type="number" step="any" id="phaseWhite" placeholder="e.g. 270" value="${r.channel === 'phase' ? r.max : ''}"></label></div>`
    }
    <label>Amplitude map (optional)<input id="ampFile" type="file" accept="${pfmFormats}"></label>
    <small>Use the same pixel grid, orientation and scan. Supply nonnegative matrix values or a linear grayscale image with black at zero. Without amplitude, all pixels receive unit weight.</small>
    <div class="err" role="alert"></div><div class="inline end">${button('phaseApply', 'Analyze phase', 'Waves', 'primary')}</div></div>`,
  );
  const apply = $('#phaseApply');
  apply.onclick = async () => {
    apply.disabled = true;
    try {
      let min = r.min,
        max = r.max;
      if (!r.values) {
        min = $('#phaseBlack').valueAsNumber;
        max = $('#phaseWhite').valueAsNumber;
        if (!Number.isFinite(min) || !Number.isFinite(max) || min === max)
          throw Error('Enter two distinct phase endpoints in degrees.');
      }
      const file = $('#ampFile').files[0],
        amp = file ? await readPFMFile(file) : null;
      if (amp && (amp.width !== r.width || amp.height !== r.height))
        throw Error('The amplitude grid must match the phase grid exactly.');
      if (amp && amp.min < 0) throw Error('Use a nonnegative amplitude magnitude.');
      if (amp && !(amp.values || amp.gray).some((v) => v > 0)) throw Error('Amplitude is zero everywhere.');
      if (!dialog.open || apply !== $('#phaseApply')) return;
      addPFMRecord({
        ...r,
        id: uid(),
        channel: 'phase',
        min,
        max,
        unit: '°',
        amplitude: amp?.values || amp?.gray || null,
        ampName: file?.name,
        description:
          (r.values
            ? 'Phase in degrees from a numeric matrix.'
            : 'Linear phase calibration from ' + min + '° at black to ' + max + '° at white.') +
          (amp ? ' Amplitude from ' + file.name + '.' : ' Phase only.'),
      });
    } catch (e) {
      if (apply === $('#phaseApply')) showErr(e);
    } finally {
      apply.disabled = false;
    }
  };
}
