'use strict';
function guide() {
  modal(
    'User guide',
    `<div class="guide">
 <h3>Overview</h3>
 <p>Open <a href="#overview">Overview</a> for a map of the collection. Choose a measurement type to browse the matching records. The two interactive examples use different PZT specimens. Select a loop feature to locate it on the plot. Switch microscopy channels to compare the same two locations. The <a href="#overview/zh">Chinese guide</a> covers the same examples.</p>
 <h3>P–E Loop Analyzer</h3>
 <p>Search the measurement selector by material, conditions or author. Choose a published trace or import a table. Use one cycle in acquisition order. Select the field and polarization columns, verify units and set the row range. For voltage input, enter film thickness in nm. Charge input requires electrode area in mm².</p>
 <p>Markers show interpolated axis crossings. The higher intercept is labeled + and the lower one −. Imprint is the mean of the two coercive fields. Pₘₐₓ is the largest observed magnitude.</p>
 <p>Loop loss uses |∮ E dP|. A small gap up to 2% of each axis span is closed for integration. Large gaps and ambiguous crossings leave affected parameters blank. Recoverable energy and efficiency require consistent unipolar charge and discharge branches.</p>
 <h3>PFM Studio</h3>
 <p>Open the scan selector and type a material, series number or channel. Try “PZT HH 0032” to see both maps at that step. You can also import an unannotated image. For quantitative lengths enter the horizontal scan width. Square pixels are assumed. For a calibrated phase map, select Phase and specify its grayscale endpoints or import a matrix in degrees. Add a registered amplitude channel if available. Avoid color bars, labels and pseudocolored screenshots.</p>
 <p>Physics-based analysis uses circular phase and amplitude. Inspect the confidence map before interpreting weak signals. Classical methods segment grayscale contrast. AI-powered models were trained on synthetic data and require experimental validation. U-Net estimates bright regions and Ensemble ResHedNet locates candidate boundaries. Choose Methods to inspect each calculation. Boundaries measure horizontal and vertical pixel interfaces. Diameter is the diameter of a disk of equal area. These are contrast statistics. PFM contrast alone cannot establish ferroelectricity.</p>
 <p>Select Local spectroscopy to explore the 60 × 60 PZT grid. Click the map or use arrow keys, then move the bias slider. Static maps were recorded separately.</p>
 <h3>Experimental Database</h3><p>Measurements include full-resolution sweeps and processed map channels. The digitized archive keeps unverified source axes separate. Browse the study index for external datasets and licensing. Select a record to see the paper, license, measurement conditions and processing notes. A series can include several measurements on related specimens. The record count does not count independent samples.</p>
 <h3>Local data</h3><p>Imported files and calculations stay in memory in this tab. Reload to clear them. Export your results before closing the page.</p>
 <div class="inline">${ext(baseUrl + '/blob/main/METHODS.md', 'Analysis methods')}<a href="#sources">Data sources and credits</a></div></div>`,
  );
}
function render() {
  stopSegmentation();
  plotObserver?.disconnect();
  $('#toast').classList.remove('on');
  const [name, id, method] = location.hash.slice(1).split('/');
  activeRoute = ['loops', 'pfm', 'database', 'sources'].includes(name) ? name : 'overview';
  $$('nav a').forEach((a) => {
    if (a.dataset.tab === activeRoute) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  const label = $('nav [aria-current]').textContent;
  view.setAttribute('aria-label', label);
  document.title = label + ' · Ferroelectric Atlas';
  if (activeRoute === 'overview') renderOverview(id);
  else if (activeRoute === 'pfm') renderPFM(id, method).catch(showErr);
  else if (activeRoute === 'database') renderDB(id, method);
  else if (activeRoute === 'sources') renderSources();
  else renderLoop(id);
  window.scrollTo(0, 0);
}
async function boot() {
  $$('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon, 21)));
  $('#guide').onclick = guide;
  const [a, b, c, d, e, extension, refs] = await Promise.all(
    ['loops.json', 'pfm/index.json?v=0.2.0', 'current.json', 'spectra.json', 'voltage.json']
      .map((s) => getData(s))
      .concat(compressedJSON('index.bin'), getData('v3/sources.json')),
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
  const additions = (kind) => extension.filter((r) => r.kind === kind);
  loops.push(...additions('loops'));
  images.push(...additions('maps'));
  currents.push(...additions('ie'));
  localSpectra.push(...additions('spec'));
  e.push(...additions('pv'));
  const highlights = [];
  for (const kind of ['loops', 'maps', 'pv', 'spec', 'ie', 'pr', 'relative', 'pund']) {
    const seen = new Set();
    for (const r of additions(kind)) {
      if (seen.has(r.doi)) continue;
      seen.add(r.doi);
      highlights.push(r);
    }
  }
  allRecords = [
    ...new Set(
      [
        loops[0],
        additions('maps').find((r) => r.channel === 'phase'),
        loops.find((r) => r.id === 'nc-relaxor-uni-95'),
        d[0],
        additions('pv')[0],
        additions('spec').find((r) => r.gridIndex),
        loops.find((r) => r.id === 'mgo-ln-a1'),
        images[0],
        c[0],
        beps,
        ...highlights,
        ...loops,
        ...images,
        ...d,
        ...c,
        ...e,
        ...extension.filter((r) => r.kind !== 'archive'),
      ].filter(Boolean),
    ),
  ];
  registerStudies(extension, refs);
  buildStudies();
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
