'use strict';
let scan,
  gray,
  pfmStats,
  pfmMode = 'outline',
  frame = 24,
  px = 30,
  py = 30,
  pfmRequest = 0,
  spf;
const scansAll = () => [...ownImages, ...images, beps];
const scanName = (r) => (r.local ? r.title : `${r.pack ? showFormula(r.material) : 'PZT'} · ${r.title}`);
function pfmChooser(r) {
  return drop(
    'scan',
    'Microscopy record',
    scansAll()
      .map((i) => option(i.id, scanName(i), r.id))
      .join(''),
  );
}
function getGray(im) {
  const c = document.createElement('canvas');
  c.width = im.width;
  c.height = im.height;
  let ctx = c.getContext('2d');
  ctx.drawImage(im, 0, 0);
  let rgba = ctx.getImageData(0, 0, c.width, c.height).data;
  const out = new Uint8Array(c.width * c.height);
  for (let j = 0, i = 0; j < out.length; j++, i += 4)
    out[j] = Math.round(0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]);
  return out;
}
function mapColor(v) {
  const stops = [
    [22, 19, 63],
    [73, 48, 139],
    [142, 53, 137],
    [210, 70, 99],
    [249, 142, 63],
    [255, 232, 154],
  ];
  const pos = Math.max(0, Math.min(1, v)) * 4.9999,
    i = Math.floor(pos);
  return stops[i].map((x, k) => Math.round(x + (stops[i + 1][k] - x) * (pos - i)));
}
const lut = Array.from({ length: 256 }, (_, i) => mapColor(i / 255));
function paint(c, width, height, get) {
  if (c.width !== width) c.width = width;
  if (c.height !== height) c.height = height;
  const ctx = c.getContext('2d'),
    im = ctx.createImageData(width, height);
  for (let k = 0, j = 0; k < im.data.length; k += 4, j++) {
    let color = get(j);
    im.data[k] = color[0];
    im.data[k + 1] = color[1];
    im.data[k + 2] = color[2];
    im.data[k + 3] = 255;
  }
  ctx.putImageData(im, 0, 0);
}
function fractionScale(r, v) {
  return r.min + ((r.max - r.min) * v) / 255;
}
const segLabels = {
  otsu: 'Otsu',
  manual: 'Manual',
  adaptive: 'Adaptive',
  gmm: 'Gaussian Mixture',
  physics: 'Physics-based',
  unet: 'U-Net',
  reshed: 'Ensemble ResHedNet',
};
let segMode, phaseData, ampData, ampLabel, prediction, inferenceWorker, updateTimer;
function stopSegmentation() {
  clearTimeout(updateTimer);
  inferenceWorker?.terminate();
  inferenceWorker = null;
}
function currentMethod() {
  if (segMode === 'physics') return 'physics';
  if (segMode === 'ai') return $('#model').value;
  return $('#algorithm').value;
}
function mapLayout(r) {
  const makeSelect = (id, title, methods) =>
    drop(id, title, methods.map((k) => option(k, segLabels[k])).join(''));
  return `<div class="grid pfmgrid">
  <section class="panel mapbox">
    <div class="toolbar">${pfmChooser(r)}<div class="modes" role="group" aria-label="Map display">
      ${[
        ['original', 'Color'],
        ['gray', 'Gray'],
        ['outline', 'Edges'],
        ['mask', 'Mask'],
      ]
        .map(([k, l]) => `<button data-mode="${k}">${l}</button>`)
        .join('')}
    </div>${fileActions(true)}</div>
    <div class="mapstage"><div class="canvaswrap"><canvas id="pfmmap" aria-label="Selected PFM map"></canvas><div class="scalebar" hidden></div></div>
    <div id="mapBusy" role="status">Reading scan…</div></div>
    <div id="range"></div>
    <div class="inline spread mapmeta"><span id="readout">${r.width} × ${r.height} px</span>
      <div class="inline maptools"><button class="link" id="quality" hidden>${icon('Layers', 16)}<span>Confidence</span></button>
      <button class="link" id="spreadView" hidden>Spread</button>
      <button class="link" id="spectra">${icon('Activity')}${r.pack ? 'PZT grid' : 'Local spectroscopy'}</button></div>
    </div>
  </section>
  <section class="panel params segmentation">
    <h2>Segmentation <button class="link" id="info" type="button" aria-haspopup="dialog">${icon('BookOpen', 17)}Methods</button></h2>
    <div class="seg-modes" role="group" aria-label="Analysis mode">
    ${[
      ['classical', 'Classical'],
      ['physics', 'Physics-based'],
      ['ai', 'AI-powered'],
    ]
      .map(([id, t]) => `<button data-seg="${id}">${t}</button>`)
      .join('')}</div>
    <div id="classicalPanel" hidden>
      <div class="inline spread method-line"><label for="algorithm">Algorithm</label>${makeSelect('algorithm', 'Algorithm', ['otsu', 'adaptive', 'gmm', 'manual'])}</div>
      <div class="seg-control" id="globalCut"><label for="threshold">Threshold</label><input id="threshold" type="range" min="0" max="255" value="127"><output id="level"></output></div>
      <div id="adaptiveFields" class="formgrid" hidden><label>Radius (px)<input type="number" id="radius" min="1" value="15"></label><label>Offset (gray)<input type="number" id="offset" min="-255" max="255" step="any" value="0"></label></div>
      <small id="gmmInfo" hidden></small>
    </div>
    <div id="physicsPanel" hidden>
      <div id="needPhase" hidden><p>Physics-based analysis needs phase angles in degrees.</p><button id="pairPhase" class="btn sm">${icon('Waves')}<span></span></button></div>
      <div id="phaseControls">
        <div class="inline spread method-line"><span id="pairTitle"></span><label class="check" id="useAmpLabel"><input id="useAmp" type="checkbox" checked>Amplitude</label></div>
        <div class="inline spread ref-row"><label for="reference">Reference (°)</label><input type="number" step="any" id="reference" aria-label="Reference angle in degrees" disabled><label class="check"><input type="checkbox" id="autoRef" checked>Auto</label></div>
        <div class="seg-control"><label for="confidence">Min. confidence</label><input id="confidence" type="range" min="0" max="100" value="10"><output id="confVal"></output></div>
      </div>
    </div>
    <div id="aiPanel" hidden>
      <div class="inline spread method-line"><label for="model">Model</label>${makeSelect('model', 'AI model', ['unet', 'reshed'])}</div>
      <div class="seg-control"><label for="cutoff">Score cutoff</label><input type="range" id="cutoff" min="1" max="99" value="50"><output id="cutVal"></output></div>
      <small id="modelNote"></small>
    </div>
    <div class="formgrid scale-fields"><label>Scan width (μm)<input id="width" value="${r.widthNm ? r.widthNm / 1000 : ''}" placeholder="Uncalibrated" type="number" step="any" min="0"></label><label>Min. area (px²)<input id="minpix" type="number" value="16" min="1"></label></div>
    <div class="err" id="segerr" role="alert"></div>
    <div id="statistics" hidden><h3 id="statTitle">Region statistics</h3><div id="stats" aria-live="polite"></div></div>
    <div id="distribution" hidden><h3 id="histTitle">Size distribution</h3><div id="hist"></div></div>
  </section></div>`;
}
function viewPfm() {
  const r = scan,
    s = pfmStats,
    c = $('#pfmmap');
  if (!c || !gray) return;
  const mode = s ? pfmMode : 'original',
    wall = s?.method === 'reshed';
  const light = [250, 250, 255],
    dark = [22, 30, 60],
    edge = [25, 255, 221],
    unknown = [141, 153, 175];
  let field = null,
    levelName = '';
  if (mode === 'quality') {
    field = segMode === 'ai' ? prediction.prob : s.confidence;
    levelName = segMode === 'ai' ? (wall ? 'Wall score' : 'Region score') : 'Confidence';
  } else if (mode === 'spread') {
    field = prediction.spread;
    levelName = 'Ensemble SD';
  }
  paint(c, r.width, r.height, (i) => {
    if (field) return lut[Math.min(255, Math.round(field[i] * (mode === 'spread' ? 510 : 255)))];
    if (mode === 'mask') return s.excluded?.[i] ? unknown : s.mask[i] ? light : dark;
    if (mode === 'outline' && (wall ? s.mask[i] : s.edges[i])) return edge;
    if (mode === 'gray') return [gray[i], gray[i], gray[i]];
    return lut[gray[i]];
  });
  $$('.modes button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  $('#quality').hidden = !s?.confidence;
  $('#quality span').textContent = segMode === 'ai' ? 'Scores' : 'Confidence';
  $('#spreadView').hidden = !(s && wall && prediction.spread);
  $('#quality').setAttribute('aria-pressed', String(mode === 'quality'));
  $('#spreadView').setAttribute('aria-pressed', String(mode === 'spread'));
  const u = +$('#width').value,
    bar = $('.scalebar');
  bar.hidden = !(u > 0);
  bar.textContent = u > 0 ? (u < 4 ? number(u * 250, 1) + ' nm' : number(u / 4) + ' μm') : '';
  const legend = $('#range');
  if (field)
    legend.innerHTML = `<span>${levelName} · 0</span><i></i><span>${mode === 'spread' ? '0.5' : '1'}</span>`;
  else if (mode === 'mask')
    legend.innerHTML =
      '<span class="key bg-key">Other</span><span class="key fg-key">' +
      (wall ? 'Wall' : s.method === 'physics' ? 'R &lt; 0' : 'Bright') +
      '</span>' +
      (s.validCount < gray.length ? '<span class="key na-key">Excluded</span>' : '');
  else
    legend.innerHTML =
      `<span>${number(r.min, 1)}</span><i class="${mode === 'gray' ? 'mono' : ''}"></i><span>${number(r.max, 1)} ${r.unit}</span>` +
      (mode === 'outline' ? '<span class="key edge-key">' + (wall ? 'Walls' : 'Edges') + '</span>' : '');
  c.setAttribute('aria-label', scanName(r) + ' · ' + (levelName || mode));
}
function clearResults(error = '', pending = '') {
  pfmStats = null;
  $('#gmmInfo').textContent = '';
  $('#segerr').textContent = error;
  $('#mapBusy').hidden = !pending;
  $('#mapBusy').textContent = pending;
  $('#outmap').disabled = true;
  $('#statistics').hidden = $('#distribution').hidden = true;
  $('#stats').innerHTML = $('#hist').innerHTML = $('#scanWarnings').innerHTML = '';
  viewPfm();
}
function showStats(s, o) {
  const wall = s.method === 'reshed',
    unit = o.widthUm ? 'μm' : 'px';
  const pct = (v) => (v == null ? '—' : number(v) + ' %');
  if (wall) {
    let pixels = 0,
      sum = 0;
    for (let i = 0; i < s.mask.length; i++)
      if (s.mask[i]) {
        pixels++;
        sum += prediction.prob[i];
      }
    s.tracePixels = pixels;
    s.traceScore = pixels ? sum / pixels : null;
  }
  const metrics = wall
    ? [
        ['Retained wall pixels', s.tracePixels.toLocaleString('en-US')],
        ['Wall pixel fraction', pct(s.fraction)],
        ['Connected traces', s.count.toLocaleString('en-US')],
        ['Mean retained score', number(s.traceScore, 3)],
        ['Mean ensemble SD', number(prediction.meanSD, 3)],
      ]
    : [
        [s.method === 'physics' ? 'Negative response area' : 'Bright area', pct(s.fraction)],
        ['Connected regions', s.count.toLocaleString('en-US')],
        ['Mean diameter', s.meanDiameter == null ? '—' : number(s.meanDiameter, 3) + ' ' + unit],
        ['Boundary density', s.wallDensity == null ? '—' : number(s.wallDensity, 3) + ' ' + unit + '⁻¹'],
      ];
  if (s.method === 'physics') metrics.unshift(['Valid pixels', pct((100 * s.validCount) / gray.length)]);
  $('#statTitle').textContent = wall ? 'Wall statistics' : 'Region statistics';
  $('#stats').innerHTML = rows(metrics);
  $('#statistics').hidden = false;
  $('#distribution').hidden = false;
  $('#histTitle').textContent = wall ? 'Wall score distribution' : 'Size distribution';
  const source = wall ? prediction.prob : s.diameters;
  const max = wall ? 1 : s.diameters.reduce((a, b) => Math.max(a, b), 0);
  const bins = new Array(15).fill(0);
  for (let d of source) bins[Math.min(14, Math.floor((d / max) * 15))]++;
  const barHeight = (n) =>
    wall ? (100 * Math.log1p(n)) / Math.log1p(Math.max(...bins)) : (100 * n) / Math.max(...bins);
  $('#hist').innerHTML = source.length
    ? `<div class="bars">${bins.map((n, i) => `<i style="height:${barHeight(n)}%" title="${number((i * max) / 15, 3)}–${number(((i + 1) * max) / 15, 3)} · ${n} ${wall ? 'pixels' : 'regions'}"></i>`).join('')}</div><div class="spread inline"><small>0</small><small>${wall ? 'Score · log pixel count' : 'Diameter (' + unit + ')'}</small><small>${number(max)}</small></div>`
    : '<small>No retained regions.</small>';
  $('#scanWarnings').innerHTML = notice([
    ...s.warnings,
    wall
      ? 'Wall scores indicate candidate contrast boundaries. A trace may span multiple walls.'
      : 'Contrast regions alone do not establish polarization direction or ferroelectricity.',
  ]);
}
function infer(method) {
  stopSegmentation();
  clearResults('', 'Running ' + segLabels[method] + '…');
  const worker = (inferenceWorker = new Worker('ai-worker.js?v=0.2.0'));
  function fail(message) {
    if (inferenceWorker !== worker) return;
    stopSegmentation();
    clearResults(message);
    $('#segerr').insertAdjacentHTML('beforeend', ' <button class="link" id="retryModel">Retry</button>');
    $('#retryModel').onclick = segmentMap;
  }
  worker.onerror = () => fail('Model execution failed. Check local assets and retry.');
  worker.onmessage = ({ data }) => {
    if (inferenceWorker !== worker) return;
    if (data.error) return fail(data.error);
    if (data.progress != null) {
      $('#mapBusy').textContent = segLabels[method] + ' · ' + Math.round(data.progress * 100) + '%';
      return;
    }
    if (data.prob?.length !== gray.length || (method === 'reshed' && data.spread?.length !== gray.length))
      return fail('The model returned an incomplete result.');
    prediction = { ...data, method };
    if (data.spread) prediction.meanSD = data.spread.reduce((a, b) => a + b, 0) / gray.length;
    stopSegmentation();
    segmentMap();
  };
  worker.postMessage({ model: method, gray, width: scan.width, height: scan.height });
}
function segmentOptions() {
  const method = currentMethod(),
    o = {
      method,
      widthUm: $('#width').value === '' && !$('#width').validity.badInput ? null : $('#width').valueAsNumber,
      minArea: $('#minpix').valueAsNumber,
    };
  if (method === 'manual') o.threshold = +$('#threshold').value;
  if (method === 'adaptive') {
    o.radius = $('#radius').valueAsNumber;
    o.offset = $('#offset').valueAsNumber;
  }
  if (method === 'physics') {
    o.phase = phaseData;
    o.amplitude = $('#useAmp').checked ? ampData : null;
    o.ref = $('#autoRef').checked ? null : $('#reference').valueAsNumber;
    o.minConfidence = +$('#confidence').value / 100;
  }
  if (segMode === 'ai') {
    o.cutoff = +$('#cutoff').value / 100;
    o.prob = prediction?.prob;
    o.spread = prediction?.spread;
  }
  return o;
}
function segmentMap() {
  clearTimeout(updateTimer);
  if (!gray) return;
  const o = segmentOptions(),
    method = o.method;
  $('#confVal').textContent = number(+$('#confidence').value / 100);
  $('#cutVal').textContent = number(+$('#cutoff').value / 100);
  if (method === 'physics' && !phaseData) return clearResults();
  try {
    if (segMode === 'ai' && prediction?.method !== method) {
      if (!inferenceWorker) infer(method);
      return;
    }
    const s = (pfmStats = PfmAnalysis.run(gray, scan.width, scan.height, o));
    $('#segerr').textContent = '';
    $('#mapBusy').hidden = true;
    $('#outmap').disabled = false;
    if (method === 'physics' && $('#autoRef').checked) $('#reference').value = s.ref.toFixed(2);
    if (s.threshold != null) {
      $('#level').textContent = s.threshold + ' / 255';
      if (method !== 'gmm') $('#threshold').value = s.threshold;
    }
    if (s.gmm)
      $('#gmmInfo').textContent =
        'Gray peaks ' + s.gmm.means.map((v) => number(v, 1)).join(' and ') + ' · threshold ' + s.threshold;
    showStats(s, o);
    viewPfm();
  } catch (e) {
    clearResults(e.message);
  }
}
function chooseSegMode(mode) {
  stopSegmentation();
  segMode = mode;
  const m = currentMethod(),
    phaseReady = !!phaseData;
  // Share built-in examples by method. Keep local data and controls out of URLs.
  if (!scan.local && (mode !== 'physics' || phaseReady)) {
    const canonical = '#pfm/' + scan.id;
    const defaultMethod = phaseReady ? 'physics' : 'otsu';
    const target = canonical + (m === defaultMethod ? '' : '/' + m);
    if (location.hash !== target && (m !== defaultMethod || location.hash !== '#pfm'))
      history.replaceState(null, '', target);
  }
  if (['quality', 'spread'].includes(pfmMode)) pfmMode = 'outline';
  $$('.seg-modes button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.seg === mode)));
  $('#classicalPanel').hidden = mode !== 'classical';
  $('#physicsPanel').hidden = mode !== 'physics';
  $('#aiPanel').hidden = mode !== 'ai';
  $('#needPhase').hidden = phaseReady;
  $('#phaseControls').hidden = !phaseReady;
  $('#globalCut').hidden = !['otsu', 'manual'].includes(m);
  $('#adaptiveFields').hidden = m !== 'adaptive';
  $('#gmmInfo').hidden = m !== 'gmm';
  $('#threshold').disabled = m === 'otsu';
  $('#modelNote').textContent =
    (m === 'reshed' ? 'Candidate walls · 3 networks' : 'Bright regions') + ' · Synthetic training only';
  segmentMap();
}
function exportPFM() {
  const s = pfmStats,
    r = scan,
    o = segmentOptions(),
    wall = s.method === 'reshed';
  const unit = o.widthUm ? 'μm' : 'px',
    prefix = r.id + '-' + s.method;
  function png(name, values, scale = 255) {
    const c = document.createElement('canvas');
    paint(c, r.width, r.height, (i) => {
      const v = Math.min(255, Math.round(values[i] * scale));
      return [v, v, v];
    });
    saveCanvas(c, prefix + '-' + name);
  }
  const metadata = {
    Record: r.id,
    Title: r.title,
    Version: $('#version').textContent,
    Mode: segMode,
    Method: segLabels[s.method],
    Target: wall
      ? 'Candidate wall pixels'
      : s.method === 'physics'
        ? 'Negative projection'
        : 'Bright contrast',
    'Width (px)': r.width,
    'Height (px)': r.height,
    'Scan width (μm)': o.widthUm,
    'Min pixels': o.minArea,
    'Input min or black': r.min,
    'Input max or white': r.max,
    'Input unit': r.unit,
    Threshold: s.threshold,
    'Radius (px)': o.radius,
    'Gray offset': o.offset,
    'GMM low mean': s.gmm?.means[0],
    'GMM high mean': s.gmm?.means[1],
    'GMM sigma': s.gmm?.sigma,
    'Reference (deg)': s.ref,
    'Auto reference': s.method === 'physics' ? o.ref == null : null,
    'Axis strength': s.strength,
    Amplitude: s.method === 'physics' ? (o.amplitude ? ampLabel : 'Unit weights') : null,
    'Min confidence': o.minConfidence,
    'Model cutoff': o.cutoff,
    'Model training': o.prob ? 'Synthetic only' : null,
    'Input clip low': o.prob ? prediction.low : null,
    'Input clip high': o.prob ? prediction.high : null,
    'Wall pixels': s.tracePixels,
    'Mean retained score': s.traceScore,
    'Mean score SD': wall ? prediction.meanSD : null,
    'Valid pixels': s.validCount,
    'Excluded pixels': gray.length - s.validCount,
    'Area (%)': s.fraction,
    Count: s.count,
    ['Mean diameter (' + unit + ')']: wall ? null : s.meanDiameter,
    ['Boundary density (' + unit + '⁻¹)']: wall ? null : s.wallDensity,
    Warnings: s.warnings.join(' | '),
    DOI: r.doi,
    License: r.license,
  };
  const choices = [
    [
      'Current image',
      'Rendered view at the original pixel resolution · PNG',
      'FileImage',
      () => saveCanvas($('#pfmmap'), prefix + '-' + pfmMode),
    ],
    ['Binary mask', 'Selected pixels in white, all others in black · PNG', 'Scan', () => png('mask', s.mask)],
    [
      wall ? 'Trace measurements' : 'Region measurements',
      wall
        ? 'Candidate pixel area for each connected trace · CSV'
        : 'Equivalent diameter and area of each region · CSV',
      'Table2',
      () =>
        csv(prefix + '-regions', [
          [
            'Record',
            wall ? 'Trace' : 'Region',
            ...(wall ? [] : ['Diameter (' + unit + ')']),
            'Area (' + unit + '²)',
          ],
          ...s.diameters.map((d, j) => [r.id, j + 1, ...(wall ? [] : [d]), (Math.PI * d * d) / 4]),
        ]),
    ],
    [
      'Analysis summary',
      'Method, parameters, coverage, statistics and source · CSV',
      'FileSpreadsheet',
      () => csv(prefix + '-analysis', [Object.keys(metadata), Object.values(metadata)]),
    ],
  ];
  if (s.excluded)
    choices.push([
      'Validity mask',
      'Included pixels in white, exclusions in black · PNG',
      'ShieldCheck',
      () =>
        png(
          'valid',
          s.excluded.map((v) => 1 - v),
        ),
    ]);
  if (s.method === 'physics')
    choices.push([
      'Confidence',
      '0 to 1 mapped to black through white · PNG',
      'Layers',
      () => png('confidence', s.confidence),
    ]);
  if (o.prob)
    choices.push([
      'Model scores',
      '0 to 1 mapped to black through white · PNG',
      'Layers',
      () => png('score', o.prob),
    ]);
  if (wall)
    choices.push([
      'Ensemble spread',
      'Standard deviation from 0 to 0.5 · PNG',
      'Waves',
      () => png('spread', o.spread, 510),
    ]);
  menu('Export image analysis', choices);
}
function imageMethods() {
  const s = pfmStats,
    width = +$('#width').value;
  let summary = segLabels[currentMethod()];
  if (s) {
    if (s.threshold != null) summary += ' · gray > ' + s.threshold;
    if (s.method === 'physics')
      summary +=
        ' · ' +
        number(s.ref, 2) +
        '° · ' +
        ($('#useAmp').checked ? 'amplitude weighted' : 'phase only') +
        ' · confidence ≥ ' +
        $('#confVal').textContent;
    if (s.method === 'adaptive')
      summary += ' · radius ' + $('#radius').value + ' px · offset ' + $('#offset').value;
    if (s.cutoff != null) summary += ' · score ≥ ' + number(s.cutoff);
  }
  modal(
    'Image processing methods',
    `<div class="guide methods">
    <div class="settings" aria-label="Current segmentation settings"><strong>${esc(scanName(scan))}</strong>
    <span>${esc(summary)}</span><span>Area ≥ ${+$('#minpix').value} px²</span>
    <span>${width > 0 ? number((1000 * width) / scan.width, 3) + ' nm/px' : 'Pixel units'}</span></div>
    <h3>Physics-based · paired phase and amplitude</h3>
    <p>Use registered channels for two approximately opposite phase states. The automatic reference φ₀ is half the angle of Σ A exp(2iφ). The mask selects R = A cos(φ − φ₀) &lt; 0. Changing the phase wrap by 360° leaves the projection unchanged. Shifting the reference by 180° swaps signs. An external reference is required to assign polarization direction.</p>
    <p>Confidence = min(1, A / mean A) × |cos(φ − φ₀)|. The gray mask class excludes weak signals below the cutoff, zero amplitude and quadrature. Confidence is a heuristic. With amplitude off, A = 1. Exclusions can break boundaries and split regions. Built-in maps use 8-bit channel values scaled to each scan. Use a numeric matrix to retain higher precision.</p>
    <h3>Classical · grayscale contrast</h3>
    <p>Otsu maximizes the variance between two classes. Manual uses a fixed gray level. Adaptive uses the local mean in a clipped square minus the chosen offset. Gaussian Mixture fits two gray populations with shared variance. The brighter class must exceed the threshold. Color imports use luminance. Crop out annotations and avoid false colors.</p>
    <h3>AI-powered · experimental</h3>
    <p>U-Net scores bright regions. Ensemble ResHedNet averages three networks trained to find contrast boundaries. Spread shows the population standard deviation of their scores. Thresholding and minimum area give connected traces. The models use grayscale, run locally and were trained on synthetic data only. They have no established accuracy for experimental PFM. Check wrap artifacts and compare with an independent reference.</p>
    <h3>Area and size</h3>
    <p>Pixels sharing a side form a component. Minimum area removes smaller components. Area fractions use valid pixels. Mean diameter averages 2√(A/π) over regions, including those at the frame. Boundary density counts horizontal and vertical interfaces between valid opposite classes per valid area. Oblique lengths can be overestimated. Pixels are assumed square. Wall scores do not measure wall thickness.</p>
    <div class="inline refs">${ext('https://doi.org/10.1109/TSMC.1979.4310076', 'Otsu (1979)')}${ext('https://doi.org/10.1038/s41467-019-09650-8', 'PFM interpretation')}${ext('https://doi.org/10.1002/advs.202203957', 'ResHedNet in PFM')}${ext(baseUrl + '/tree/main/scripts/models', 'Training & validation')}${ext(baseUrl + '/blob/main/METHODS.md', 'Full methods')}</div>
  </div>`,
    'methods-dialog',
  );
}
async function readMap(r) {
  if (r.gray) return r.gray;
  const im = new Image();
  await populateImage(im, r);
  if (im.naturalWidth !== r.width || im.naturalHeight !== r.height)
    throw Error('The map dimensions do not match its record.');
  return getGray(im);
}
function wireMap(r) {
  $('#outmap').onclick = exportPFM;
  $('#info').onclick = imageMethods;
  $('#spectra').onclick = () => route('pfm/' + beps.id);
  $$('.modes button').forEach(
    (el) =>
      (el.onclick = () => {
        pfmMode = el.dataset.mode;
        viewPfm();
      }),
  );
  for (const [id, k] of [
    ['quality', 'quality'],
    ['spreadView', 'spread'],
  ]) {
    $('#' + id).onclick = () => {
      pfmMode = pfmMode === k ? 'outline' : k;
      viewPfm();
    };
  }
  $$('.seg-modes button').forEach((el) => (el.onclick = () => chooseSegMode(el.dataset.seg)));
  $('#algorithm').onchange = () => chooseSegMode('classical');
  $('#model').onchange = () => chooseSegMode('ai');
  $('#useAmp').onchange = segmentMap;
  $('#autoRef').onchange = () => {
    $('#reference').disabled = $('#autoRef').checked;
    segmentMap();
  };
  for (let id of ['radius', 'offset', 'threshold', 'reference', 'confidence', 'cutoff', 'width', 'minpix']) {
    $('#' + id).oninput = () => {
      clearTimeout(updateTimer);
      if (gray.length < 500000) {
        segmentMap();
        return;
      }
      $('#outmap').disabled = true;
      updateTimer = setTimeout(segmentMap, 90);
    };
  }
  const c = $('#pfmmap');
  c.parentElement.style.setProperty('--aspect', String(r.width / r.height));
  if (Math.max(r.width, r.height) < 200) c.style.imageRendering = 'pixelated';
  c.onpointermove = (e) => {
    const b = c.getBoundingClientRect(),
      x = Math.max(0, Math.min(r.width - 1, Math.floor(((e.clientX - b.left) * r.width) / b.width))),
      y = Math.max(0, Math.min(r.height - 1, Math.floor(((e.clientY - b.top) * r.height) / b.height))),
      i = y * r.width + x;
    let value = number(r.values?.[i] ?? fractionScale(r, gray[i])) + ' ' + r.unit;
    if (pfmStats) {
      if (pfmMode === 'spread') value = 'SD ' + number(prediction.spread[i], 3);
      else if (segMode === 'ai') value += ' · score ' + number(prediction.prob[i], 3);
      else if (segMode === 'physics')
        value += ' · ' + (pfmStats.excluded[i] ? 'excluded' : 'C ' + number(pfmStats.confidence[i], 2));
    }
    $('#readout').textContent = 'x ' + x + ' · y ' + y + ' · ' + value;
  };
  c.onpointerleave = () => ($('#readout').textContent = r.width + ' × ' + r.height + ' px');
}
async function renderPFM(id, method) {
  const seq = ++pfmRequest;
  scan = scansAll().find((s) => s.id === id) || scan || images[0];
  const r = scan,
    isGrid = r === beps;
  const summary = details(
    r,
    [
      ['Material', r.material],
      ['Source', r.local ? 'Local import' : r.source],
      ['Grid', r.width + ' × ' + r.height],
    ],
    r.local || r.pack ? '' : `<p>${esc(scans.notes)}</p>`,
  );
  phaseData = ampData = ampLabel = prediction = gray = pfmStats = null;
  pfmMode = 'outline';
  view.innerHTML = (isGrid ? spectraLayout() : mapLayout(r)) + summary + '<div id="scanWarnings"></div>';
  wireDetails(r);
  $('#scan').onchange = (e) => route('pfm/' + e.target.value);
  $('#inmap').onclick = importPFM;
  $('#outmap').disabled = true;
  if (isGrid) return startSpectra(seq);
  const phase = r.channel === 'phase',
    paired =
      phase && !r.local
        ? images.find(
            (i) =>
              i.channel === 'amplitude' &&
              i.doi === r.doi &&
              i.group === r.group &&
              i.id === r.id.replace(/phase$/, 'amplitude') &&
              i.min >= 0 &&
              i.width === r.width &&
              i.height === r.height,
          )
        : null;
  try {
    const [arr, amp] = await Promise.all([readMap(r), paired ? readMap(paired).catch(() => null) : null]);
    if (seq !== pfmRequest || activeRoute !== 'pfm') return;
    gray = arr;
    if (phase) {
      phaseData = r.values || Float32Array.from(gray, (v) => fractionScale(r, v));
      ampData = r.amplitude || (amp && Float32Array.from(amp, (v) => fractionScale(paired, v)));
      ampLabel = r.ampName || paired?.title;

      $('#pairTitle').title = ampData ? ampLabel : 'Unit amplitude';
      $('#useAmp').checked = !!ampData;
      $('#useAmpLabel').hidden = !ampData;
      if (!ampData) {
        $('#pairTitle').textContent =
          r.id === 'mixed-lateral-phase'
            ? 'Phase only · signed amplitude'
            : paired
              ? 'Phase only · amplitude unavailable'
              : 'Phase only';
      } else $('#pairTitle').textContent = 'Phase weighting';
    } else {
      const alt = images.find(
        (i) =>
          i.channel === 'phase' &&
          i.doi === r.doi &&
          i.group === r.group &&
          i.id === r.id.replace(/(amplitude|topography)$/, 'phase'),
      );
      $('#pairPhase').hidden = !r.local && !alt;
      $('#pairPhase span').textContent = r.local
        ? 'Set phase calibration'
        : alt
          ? 'Open ' + alt.title.toLowerCase()
          : '';
      $('#pairPhase').onclick = () =>
        r.local
          ? configurePhase({
              ...r,
              widthNm: $('#width').valueAsNumber > 0 ? 1000 * $('#width').valueAsNumber : undefined,
            })
          : route('pfm/' + alt.id);
    }
    wireMap(r);
    if (method === 'unet' || method === 'reshed') {
      $('#model').value = method;
      chooseSegMode('ai');
    } else if (['otsu', 'manual', 'gmm', 'adaptive'].includes(method)) {
      $('#algorithm').value = method;
      chooseSegMode('classical');
    } else chooseSegMode(phase ? 'physics' : 'classical');
  } catch (e) {
    if (seq === pfmRequest && activeRoute === 'pfm') clearResults('Could not load this map. ' + e.message);
  }
}
function spectraLayout() {
  return `<section class="panel spec"><div class="toolbar">${pfmChooser(beps)}<button class="link" id="backmap">${icon('Image')}Static maps</button>${fileActions(true)}</div>
 <div class="specgrid"><div><div class="canvaswrap specwrap"><canvas tabindex="0" id="specmap" width="60" height="60" aria-label="Select grid location by click or arrow keys"></canvas><span id="target"></span></div>
 <div id="range"><span>${number(beps.min * 1e4)}</span><i></i><span>${number(beps.max * 1e4)} × 10⁻⁴ a.u.</span></div>
 <label class="spread inline" for="frame"><span id="frameText">Bias step</span><b id="bias"></b></label><input type="range" id="frame" min="0" value="${frame}" max="95"></div>
 <div class="specplot"><div class="inline spread"><h2>Local response</h2><span id="pixel"></span></div><div class="plot" id="pixelplot"></div><small>60 × 60 grid · 96 bias steps per pixel · 2 μm scan width</small></div></div>
 <p class="hint">The grid is a separate measurement from the static PFM maps. White pixels indicate missing samples.</p></section>`;
}
function gridValue(x, y, t) {
  return spf[(y * 60 + x) * 96 + t];
}
function refreshLocal() {
  $('#target').style.cssText = `left:${(100 * (px + 0.5)) / 60}%;top:${(100 * (py + 0.5)) / 60}%`;
  $('#pixel').textContent = `x ${px} · y ${py}`;
  let ps = beps.voltage.map((v, i) => [v, gridValue(px, py, i) * 1e4]);
  chart($('#pixelplot'), [{ points: ps, color: blue }], {
    xlabel: 'Tip bias (V)',
    ylabel: 'Piezoresponse (10⁻⁴ a.u.)',
    xunit: 'V',
    yunit: '× 10⁻⁴ a.u.',
  });
  let v = ps[frame];
  if (!isFinite(v[1])) return;
  const svg = $('#pixelplot svg'),
    path = $('path', svg);
  if (!ps.every((p) => isFinite(p[1]))) return;
  let coords = path.getAttribute('d').split(/[ML]/)[frame + 1].split(' ');
  svg.insertAdjacentHTML(
    'beforeend',
    `<circle cx="${coords[0]}" cy="${coords[1]}" fill="${coral}" stroke="white" stroke-width="1.5" r="5.5"/>`,
  );
}
async function startSpectra(seq) {
  $('#backmap').onclick = () => route('pfm/' + images[0].id);
  if (!spf) spf = new Float32Array(await getData('pfm/' + beps.file, true));
  if (seq !== pfmRequest || activeRoute !== 'pfm') return;
  const c = $('#specmap');
  function updateStep() {
    frame = +$('#frame').value;
    $('#frameText').textContent = `Bias step ${frame + 1} of 96`;
    $('#bias').textContent = number(beps.voltage[frame]) + ' V';
    paint(c, 60, 60, (i) => {
      const v = spf[i * 96 + frame];
      return Number.isFinite(v) ? mapColor((v - beps.min) / (beps.max - beps.min)) : [255, 255, 255];
    });
    refreshLocal();
  }
  c.onclick = (e) => {
    let rect = c.getBoundingClientRect();
    px = Math.max(0, Math.min(59, Math.floor(((e.clientX - rect.left) * 60) / rect.width)));
    py = Math.max(0, Math.min(59, Math.floor(((e.clientY - rect.top) * 60) / rect.height)));
    refreshLocal();
  };
  c.onkeydown = (e) => {
    if (!e.key.startsWith('Arrow')) return;
    e.preventDefault();
    px = Math.min(59, Math.max(0, px + (e.key === 'ArrowRight') - (e.key === 'ArrowLeft')));
    py = Math.min(59, Math.max(0, py + (e.key === 'ArrowDown') - (e.key === 'ArrowUp')));
    refreshLocal();
  };
  $('#frame').oninput = updateStep;
  updateStep();
  observePlot($('#pixelplot'), refreshLocal);
  $('#outmap').disabled = false;
  $('#outmap').onclick = () =>
    menu('Export spectroscopy', [
      [
        'Local spectrum',
        'Selected pixel · CSV',
        'ChartSpline',
        () =>
          csv(`spectrum-${px}-${py}`, [
            ['Pixel x', 'Pixel y', 'Bias (V)', 'Piezoresponse (a.u.)', 'DOI'],
            ...beps.voltage.map((v, i) => [px, py, v, gridValue(px, py, i), beps.doi]),
          ]),
      ],
      [
        'Response map',
        '60 × 60 pixels at the selected bias step · CSV',
        'Table2',
        () =>
          csv('map-step-' + (frame + 1), [
            ['Pixel x', 'Pixel y', 'Bias (V)', 'Piezoresponse (a.u.)', 'DOI'],
            ...Array.from({ length: 3600 }, (_, i) => [
              i % 60,
              Math.floor(i / 60),
              beps.voltage[frame],
              spf[i * 96 + frame],
              beps.doi,
            ]),
          ]),
      ],
      ['Full grid', 'Raw float32 array and metadata · ZIP', 'Download', () => downloadGrid()],
    ]);
}
function downloadGrid() {
  getData('pfm/' + beps.file, true)
    .then((bytes) =>
      download(
        'pzt-grid.zip',
        fflate.zipSync({
          'index.json': fflate.strToU8(JSON.stringify(scans, null, 2)),
          [beps.file]: new Uint8Array(bytes),
        }),
        'application/zip',
      ),
    )
    .catch(showErr);
}
