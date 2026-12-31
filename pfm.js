'use strict';
let scan,
  gray,
  pfmStats,
  pfmMode = 'outline',
  stored,
  frame = 24,
  px = 30,
  py = 30,
  pfmRequest = 0,
  spf;
const scansAll = () => [...ownImages, ...images, beps];
const scanName = (r) => (r.local ? r.title : `PZT · ${r.title}`);
function pfmChooser(r) {
  return drop(
    'scan',
    'Microscopy record',
    scansAll()
      .map((i) => option(i.id, scanName(i), r.id))
      .join(''),
  );
}
function importPFM() {
  uploader(
    '.png,.jpg,.jpeg,.webp,.bmp',
    'Import a PFM map',
    'PNG, JPG, WebP or BMP · Grayscale, with labels cropped out',
    async (file) => {
      if (!/\.(png|jpe?g|bmp|webp)$/i.test(file.name)) throw Error('Select a PNG, JPG, WebP or BMP image.');
      const bmp = await createImageBitmap(file);
      if (bmp.width * bmp.height > 8388608 || Math.max(bmp.width, bmp.height) > 8192) {
        bmp.close();
        throw Error('Crop the map to 8 megapixels or less and 8,192 pixels per side.');
      }
      const obj = {
        local: true,
        title: file.name,
        id: uid(),
        material: 'Local image',
        source: 'Local import',
        width: bmp.width,
        height: bmp.height,
        unit: 'gray',
        min: 0,
        max: 255,
        channel: 'image',
        description:
          'RGB input is converted to 8-bit luminance. Enter a scan width for calibrated lengths. Use unannotated maps with square pixels.',
      };
      obj.gray = getGray(bmp);
      bmp.close();
      ownImages.unshift(obj);
      scan = obj;
      route('pfm');
    },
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
function viewPfm() {
  const r = scan,
    s = pfmStats,
    c = $('#pfmmap');
  if (!c || !s) return;
  const light = [250, 250, 255],
    dark = [22, 30, 60],
    edge = [25, 255, 221];
  paint(c, r.width, r.height, (i) =>
    pfmMode === 'mask'
      ? s.mask[i]
        ? light
        : dark
      : pfmMode === 'outline' && s.edges[i]
        ? edge
        : pfmMode === 'gray'
          ? [gray[i], gray[i], gray[i]]
          : lut[gray[i]],
  );
  $$('.modes button').forEach((b) =>
    b.setAttribute('aria-pressed', b.dataset.mode === pfmMode ? 'true' : 'false'),
  );
  const u = +$('#width').value;
  const bar = $('.scalebar');
  bar.hidden = !u;
  bar.textContent = u ? (u < 4 ? number(u * 250, 1) + ' nm' : number(u / 4) + ' μm') : '';
  $('#range').innerHTML =
    pfmMode === 'mask'
      ? '<span>Dark</span><i class="bw"></i><span>Bright</span>'
      : `<span>${number(r.min, 1)}</span><i class="${pfmMode === 'gray' ? 'mono' : ''}"></i><span>${number(r.max, 1)} ${r.unit}</span>`;
}
function segmentMap() {
  const r = scan,
    um = $('#width').value,
    minArea = +$('#minpix').value;
  if (!gray) return;
  let err = $('#segerr');
  err.textContent = '';
  if ((um && +um <= 0) || minArea < 1 || !Number.isInteger(minArea)) {
    err.textContent = 'Use a positive width or leave it blank. The area must be a positive integer.';
    $('#outmap').disabled = true;
    return;
  }
  const s = (pfmStats = AtlasCore.segment(gray, r.width, r.height, {
    threshold: $('#auto').checked ? null : +$('#threshold').value,
    widthUm: um || null,
    minArea,
  }));
  $('#outmap').disabled = false;
  $('#threshold').value = s.threshold;
  $('#threshold').disabled = $('#auto').checked;
  $('#level').textContent = s.threshold + ' / 255';
  const unit = um ? 'μm' : 'px';
  $('#stats').innerHTML = rows([
    ['Bright area', number(s.fraction) + ' %'],
    ['Connected regions', s.count.toLocaleString('en-US')],
    ['Mean diameter', number(s.meanDiameter, 3) + ' ' + unit],
    ['Boundary density', number(s.wallDensity, 3) + ' ' + unit + '⁻¹'],
  ]);
  let max = s.diameters.reduce((a, b) => Math.max(a, b), 0);
  const bins = new Array(15).fill(0);
  for (let d of s.diameters) bins[Math.min(bins.length - 1, Math.floor((d / max) * bins.length))]++;
  $('#hist').innerHTML = s.count
    ? `<div class="bars" aria-label="Region diameter distribution">${bins.map((n, i) => `<i style="height:${(100 * n) / Math.max(...bins)}%" title="${number((i * max) / 15, 3)}–${number(((i + 1) * max) / 15, 3)} ${unit} · ${n} regions"></i>`).join('')}</div><div class="spread inline"><small>0</small><small>Diameter (${unit})</small><small>${number(max, 3)}</small></div>`
    : '<small>No regions at this threshold.</small>';
  $('#scanWarnings').innerHTML = notice([
    ...s.warnings,
    'Segmentation measures image contrast. Phase wrapping, noise and scan edges can affect the result.',
  ]);
  viewPfm();
}
function exportPFM() {
  const s = pfmStats,
    r = scan,
    u = $('#width').value,
    unit = u ? 'μm' : 'px';
  menu('Export image analysis', [
    [
      'Current image',
      'Rendered map at the original pixel resolution · PNG',
      'FileImage',
      () => saveCanvas($('#pfmmap'), r.id + '-' + pfmMode),
    ],
    [
      'Binary mask',
      'Bright regions in white · PNG',
      'Scan',
      () => {
        const c = document.createElement('canvas');
        paint(c, r.width, r.height, (i) => (s.mask[i] ? [255, 255, 255] : [0, 0, 0]));
        saveCanvas(c, r.id + '-mask');
      },
    ],
    [
      'Region measurements',
      'Equivalent diameter and area of each region · CSV',
      'Table2',
      () =>
        csv(r.id + '-regions', [
          ['Record', 'Region', 'Diameter (' + unit + ')', 'Area (' + unit + '²)'],
          ...s.diameters.map((d, j) => [r.id, j + 1, d, (Math.PI * d * d) / 4]),
        ]),
    ],
    [
      'Analysis summary',
      'Threshold, scale, measurements and attribution · CSV',
      'FileSpreadsheet',
      () =>
        csv(r.id + '-analysis', [
          [
            'Record',
            'Title',
            'Threshold',
            'Min pixels',
            'Scan width (μm)',
            'Area (%)',
            'Count',
            'Mean diameter (' + unit + ')',
            'Density (' + unit + '⁻¹)',
            'DOI',
          ],
          [
            r.id,
            r.title,
            s.threshold,
            $('#minpix').value,
            u,
            s.fraction,
            s.count,
            s.meanDiameter,
            s.wallDensity,
            r.doi,
          ],
        ]),
    ],
  ]);
}
function imageMethods() {
  const s = pfmStats;
  const width = +$('#width').value;
  const settings =
    s && !$('#segerr').textContent
      ? `<div class="settings" aria-label="Current segmentation settings">
         <strong>${esc(scanName(scan))}</strong>
         <span>${$('#auto').checked ? 'Otsu' : 'Manual'} · gray &gt; ${s.threshold}</span>
         <span>Area ≥ ${+$('#minpix').value} px²</span>
         <span>${width ? number((1000 * width) / scan.width, 3) + ' nm/px' : 'Pixel units'}</span>
       </div>`
      : '';
  modal(
    'Image processing methods',
    `<div class="guide methods">
   ${settings}
   <h3>1. Prepare the image</h3>
   <p>Use a single grayscale channel. Crop out captions, axes and scale bars. Each built-in map is scaled to 0–255 over its own range. RGB imports use rounded luminance (0.2126 R + 0.7152 G + 0.0722 B). False colors can distort contrast.</p>
   <h3>2. Separate bright and dark pixels</h3>
   <p>Otsu’s method selects the gray level that maximizes variance between the two classes. Turn off Auto to set the threshold manually. Only pixels strictly above it enter the bright class. The threshold is in gray levels, even for phase maps.</p>
   <h3>3. Identify connected regions</h3>
   <p>Four-connectivity joins bright pixels that share a side. Diagonal contact alone keeps regions separate. Regions smaller than the minimum area are removed. <b>Mask</b> shows the result. <b>Edges</b> highlights the bright side of each internal boundary.</p>
   <h3>4. Measure area, size and boundaries</h3>
   <p>Scan width divided by image width gives the pixel size, assuming square pixels. Leave width blank to work in pixels.</p>
   <ul>
    <li><b>Bright area</b> is the percentage of all pixels retained in the mask.</li>
    <li><b>Mean diameter</b> averages 2√(A/π) across regions of area A. The histogram counts regions by diameter. Regions cut by the frame are included.</li>
    <li><b>Boundary density</b> divides internal boundary length by total image area. Each side between unlike pixels counts once. This can overestimate diagonal lengths.</li>
   </ul>
   <h3>Interpretation</h3>
   <p>These measurements describe contrast. They cannot establish polarization sign or identify physical domain walls by themselves. Check for phase wrapping and weak amplitude. The algorithm does not unwrap phase or mask low-amplitude pixels.</p>
   <div class="inline refs">${ext('https://doi.org/10.1109/TSMC.1979.4310076', 'Otsu (1979)')}${ext('https://doi.org/10.1038/s41467-019-09650-8', 'PFM interpretation')}${ext(baseUrl + '/blob/main/METHODS.md', 'Full methods')}</div></div>`,
    'methods-dialog',
  );
}
async function renderPFM(id) {
  const seq = ++pfmRequest;
  scan = scansAll().find((s) => s.id === id) || scan || images[0];
  const r = scan,
    isGrid = scan === beps;
  const summary = details(
    r,
    [
      ['Material', r.material],
      ['Source', r.local ? 'Local import' : 'Agar et al.'],
      ['Grid', r.width + ' × ' + r.height],
    ],
    r.local ? '' : `<p>${esc(scans.notes)}</p>`,
  );
  gray = null;
  pfmStats = null;
  view.innerHTML =
    (isGrid
      ? spectraLayout()
      : `<div class="grid pfmgrid">
 <section class="panel mapbox"><div class="toolbar">${pfmChooser(r)}<div class="modes">${[
   ['original', 'Color'],
   ['gray', 'Gray'],
   ['outline', 'Edges'],
   ['mask', 'Mask'],
 ]
   .map(([k, l]) => `<button data-mode="${k}">${l}</button>`)
   .join('')}</div>${fileActions(true)}</div>
 <div class="mapstage"><div class="canvaswrap"><canvas id="pfmmap" aria-label="Selected PFM map"></canvas><div class="scalebar" hidden></div></div></div>
 <div id="range"></div>
 <div class="inline spread mapmeta"><span id="readout">${r.width} × ${r.height} px</span><button class="link" id="spectra">${icon('Activity')}Local spectroscopy</button></div></section>
 <section class="panel params"><h2>Segmentation <button class="link" id="info" type="button" aria-haspopup="dialog">${icon('BookOpen', 17)}Methods</button></h2>
 <div class="inline spread"><label for="threshold">Threshold</label><label class="check"><input type="checkbox" id="auto" checked> Auto (Otsu)</label></div>
 <div class="inline spread slider"><input id="threshold" type="range" min="0" max="255" value="127"><output id="level"></output></div>
 <div class="formgrid"><label>Scan width (μm)<input id="width" value="${r.widthNm ? r.widthNm / 1000 : ''}" placeholder="Uncalibrated" type="number" step="any" min="0"></label><label>Min. area (px²)<input id="minpix" type="number" value="16" min="1"></label></div><div class="err" id="segerr"></div>
 <h3>Region statistics</h3><div id="stats"></div><h3>Size distribution</h3><div id="hist"></div></section></div>`) +
    summary +
    '<div id="scanWarnings"></div>';
  wireDetails(r);
  $('#scan').onchange = (e) => route('pfm/' + e.target.value);
  $('#inmap').onclick = importPFM;
  $('#outmap').disabled = true;
  if (isGrid) return startSpectra(seq);
  $('#info').onclick = imageMethods;
  $('#spectra').onclick = () => route('pfm/' + beps.id);
  try {
    let arr = r.gray;
    if (!arr) {
      let im = new Image();
      im.src = 'data/pfm/' + r.file;
      await im.decode();
      arr = getGray(im);
    }
    if (seq !== pfmRequest || activeRoute !== 'pfm') return;
    gray = arr;
    $('#outmap').onclick = exportPFM;
    $$('.modes button').forEach(
      (el) =>
        (el.onclick = () => {
          pfmMode = el.dataset.mode;
          viewPfm();
        }),
    );
    const c = $('#pfmmap');
    c.onpointermove = (e) => {
      const b = c.getBoundingClientRect(),
        x = Math.min(r.width - 1, Math.max(0, Math.floor(((e.clientX - b.left) * r.width) / b.width))),
        y = Math.min(r.height - 1, Math.max(0, Math.floor(((e.clientY - b.top) * r.height) / b.height)));
      $('#readout').textContent =
        `x ${x}  ·  y ${y}  ·  ${number(fractionScale(r, gray[y * r.width + x]))} ${r.unit}`;
    };
    c.onpointerleave = () => ($('#readout').textContent = `${r.width} × ${r.height} px`);
    for (let k of ['#auto', '#threshold', '#width', '#minpix']) $(k).oninput = segmentMap;
    segmentMap();
  } catch (e) {
    toast('Could not load the image. Select another scan or reload.');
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
