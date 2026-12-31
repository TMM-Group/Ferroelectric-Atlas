'use strict';
function guide() {
  modal(
    'User guide',
    `<div class="guide">
 <h3>P–E Loop Analyzer</h3>
 <p>Choose a published trace or import a table. Use one cycle in acquisition order. Select the field and polarization columns, verify units and set the row range. For voltage input, enter film thickness in nm. Charge input requires electrode area in mm².</p>
 <p>Markers show interpolated axis crossings. The higher intercept is labeled + and the lower one −. Imprint is the mean of the two coercive fields. Pₘₐₓ is the largest observed magnitude.</p>
 <p>Loop loss uses |∮ E dP|. A small gap up to 2% of each axis span is closed for integration. Large gaps and ambiguous crossings leave affected parameters blank. Recoverable energy and efficiency require consistent unipolar charge and discharge branches.</p>
 <h3>PFM Studio</h3>
 <p>Choose an experimental channel or import an unannotated image. For quantitative lengths enter the horizontal scan width. Square pixels are assumed. Images are converted to 8-bit luminance. Avoid color bars, labels and pseudocolored screenshots.</p>
 <p>Auto mode sets an Otsu threshold. Bright, four-connected regions smaller than the minimum area are discarded. Boundaries measure horizontal and vertical pixel interfaces. Diameter is the diameter of a disk of equal area. These are contrast statistics. PFM contrast alone cannot establish ferroelectricity.</p>
 <p>Select Local spectroscopy to explore the 60 × 60 PZT grid. Click the map or use arrow keys, then move the bias slider. Static maps were recorded separately.</p>
 <h3>Experimental Database</h3><p>Select a record to see the paper, license, measurement conditions and processing notes. A series can include several measurements on related specimens. The record count does not count independent samples.</p>
 <h3>Local data</h3><p>Imported files and calculations stay in memory in this tab. Reload to clear them. Export your results before closing the page.</p>
 <div class="inline">${ext(baseUrl + '/blob/main/METHODS.md', 'Analysis methods')}<a href="#sources">Data sources and credits</a></div></div>`,
  );
}
function render() {
  plotObserver?.disconnect();
  $('#toast').classList.remove('on');
  const [name, id] = location.hash.slice(1).split('/');
  activeRoute = ['pfm', 'database', 'sources'].includes(name) ? name : 'loops';
  $$('nav a').forEach((a) => {
    if (a.dataset.tab === activeRoute) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  const label = $('nav [aria-current]').textContent;
  view.setAttribute('aria-label', label);
  document.title = label + ' · Ferroelectric Atlas';
  if (activeRoute === 'pfm') renderPFM(id).catch(showErr);
  else if (activeRoute === 'database') renderDB(id);
  else if (activeRoute === 'sources') renderSources();
  else renderLoop(id);
  window.scrollTo(0, 0);
}
async function boot() {
  $$('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon, 21)));
  $('#guide').onclick = guide;
  const [a, b, c, d, e] = await Promise.all(
    ['loops.json', 'pfm/index.json?v=0.1.1', 'current.json', 'spectra.json', 'voltage.json'].map((s) =>
      getData(s),
    ),
  );
  loops = a;
  scans = b;
  currents = c;
  localSpectra = d;
  for (let [group, kind] of [
    [loops, 'loops'],
    [c, 'ie'],
    [d, 'spec'],
    [e, 'pv'],
  ])
    group.forEach((r) => (r.kind = kind));
  for (let r of loops) r.stats = AtlasCore.analyze(r.points);
  function mapRecord(r, kind) {
    return {
      ...r,
      kind,
      material: b.material,
      formula: b.material,
      source: 'Agar et al. · Zenodo',
      doi: b.doi,
      url: b.sourceUrl,
      originalUrl: b.paperUrl,
      citation: b.title,
      license: b.license,
      licenseUrl: b.licenseUrl,
      description: r.processing,
      provenance: 'Processed data',
      method: kind === 'maps' ? (r.channel === 'topography' ? 'AFM' : 'PFM') : 'BEPS',
      conditions: `${b.thicknessNm} nm film · ${r.widthNm / 1000} μm scan · ${r.width} × ${r.height}`,
    };
  }
  images = b.images.map((r) => mapRecord(r, 'maps'));
  beps = mapRecord(b.spectra, 'grid');
  allRecords = [
    ...loops.slice(0, 4),
    images[0],
    beps,
    d[0],
    c[0],
    e[0],
    loops.find((r) => r.id === 'dma-303k'),
    ...loops,
    ...images,
    ...d,
    ...c,
    ...e,
  ].filter((r, i, arr) => r && arr.indexOf(r) === i);
  window.onhashchange = () => {
    if (dialog.open) dialog.close();
    render();
  };
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !dialog.open && $('.expanded')) $('#expand').click();
  });
  render();
}
boot().catch((e) => {
  view.innerHTML = `<section class="panel errorpage"><h2>Could not open the workspace</h2><p>${esc(e.message)}</p>${button('retry', 'Reload', 'RotateCcw')}</section>`;
  $('#retry').onclick = () => location.reload();
});
