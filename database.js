'use strict';
let searchState = { q: '', kind: '', material: '', source: '', page: 1 },
  filtered = [];
const kindName = {
  loops: 'P–E loops',
  maps: 'PFM maps',
  grid: 'Spectroscopy grid',
  spec: 'Local PFM spectra',
  pv: 'P–V loops',
  ie: 'I–E traces',
};
function openRecord(r) {
  if (r.kind === 'loops') {
    zoom = 1;
    overlays = [];
    route('loops/' + r.id);
  } else if (['maps', 'grid'].includes(r.kind)) route('pfm/' + r.id);
  else recordModal(r);
}
function chartType(r, c) {
  if (r.kind === 'ie')
    return { xlabel: 'Electric field (kV/cm)', ylabel: 'Current (mA)', xunit: 'kV/cm', yunit: 'mA' };
  if (r.kind === 'pv')
    return { xlabel: 'Voltage (V)', ylabel: 'Polarization (μC/cm²)', xunit: 'V', yunit: 'μC/cm²' };
  if (r.kind === 'spec')
    return {
      xlabel: 'Bias (V)',
      ylabel: c === 'amplitude' ? `Amplitude (${r.units.amplitude})` : 'Phase (°)',
      xunit: 'V',
      yunit: r.units[c],
    };
  return {};
}
function recordModal(r) {
  let isMap = r.kind === 'maps',
    isGrid = r.kind === 'grid',
    isSpec = r.kind === 'spec',
    inside = ['maps', 'grid', 'loops'].includes(r.kind);
  const extra = r.seriesId
    ? allRecords.filter((l) => l.id !== r.id && l.seriesId === r.seriesId && l.kind !== r.kind)
    : [];
  modal(
    labelOf(r),
    `<div class="inline spread dialogbar"><span class="tag">${esc(r.method)}</span><div class="actions">${button('getRecord', 'Download', 'Download', 'sm')}${inside ? button('openRec', r.kind === 'loops' ? 'Open analyzer' : 'Open PFM Studio', r.kind === 'loops' ? 'Activity' : 'Microscope', 'sm primary') : ''}</div></div>
 ${isMap ? `<img class="fullscan" alt="${esc(r.title)}" src="data/pfm/${r.file}">` : isGrid ? `<p>3,600 local loops · 96 bias steps per location. Open PFM Studio to explore the grid.</p>` : `<div id="mini" class="plot"></div>${isSpec ? '<div id="phasechart" class="plot"></div>' : ''}`}
 <p>${esc(r.description)}</p>
 ${rows([
   ['Material', esc(showFormula(r.material))],
   ['Composition', esc(showFormula(r.formula))],
   ['Conditions', esc(r.conditions)],
   ['Provenance', esc(r.provenance)],
   ['Source', ext(r.url, r.source)],
   ['Reference', ext(r.originalUrl || r.url, r.citation || r.doi)],
   ['Figure', esc(r.figure)],
   ['License', ext(r.licenseUrl, r.license)],
   ['Record ID', esc(r.id)],
 ])}
 ${extra.length ? `<h3>Related measurements</h3><small>Same study and material series. Measurement locations may differ.</small><div class="related">${extra.map((l) => `<button class="link" data-rec="${l.id}">${esc(l.title)} ${icon('ExternalLink', 14)}</button>`).join('')}</div>` : ''}
 <button class="link" id="copylink">${icon('Link2', 16)} Copy record link</button>`,
    'record',
  );
  if (inside) $('#openRec').onclick = () => openRecord(r);
  $('#getRecord').onclick = () => {
    if (isMap) {
      const a = document.createElement('a');
      a.download = r.file;
      a.href = 'data/pfm/' + r.file;
      a.click();
    } else if (isGrid) downloadGrid();
    else if (isSpec)
      csv(r.id, [
        ['Channel', 'Bias (V)', 'Response', 'Unit', 'DOI'],
        ...['amplitude', 'phase'].flatMap((k) => r[k].map(([x, y]) => [k, x, y, r.units[k], r.doi])),
      ]);
    else if (r.kind === 'loops') saveLoops([r]);
    else
      csv(r.id, [[chartType(r).xlabel, chartType(r).ylabel, 'DOI'], ...r.points.map((p) => [...p, r.doi])]);
  };
  if (!isGrid && !isMap) {
    chart(
      $('#mini'),
      [{ points: isSpec ? r.amplitude : r.points, color: blue }],
      chartType(r, 'amplitude'),
    );
    if (isSpec) chart($('#phasechart'), [{ points: r.phase, color: coral }], chartType(r, 'phase'));
  }
  $$('[data-rec]', dialog).forEach(
    (b) => (b.onclick = () => recordModal(allRecords.find((l) => l.id === b.dataset.rec))),
  );
  $('#copylink').onclick = async () => {
    const url = location.href.split('#')[0] + '#database/' + r.id;
    try {
      await navigator.clipboard.writeText(url);
      $('#copylink').textContent = 'Link copied';
    } catch {
      $('#copylink').textContent = url;
    }
  };
}
function thumbnail(r) {
  if (r.kind === 'maps') return `<img class="thumb" loading="lazy" src="data/pfm/${r.file}" alt="">`;
  if (r.kind === 'grid') return `${icon('Scan', 29)}`;
  let p = r.points || r.amplitude,
    [x, X, y, Y] = bounds(p);
  return `<svg class="spark" aria-hidden="true" width="62" height="34" viewBox="0 0 62 34"><path fill="none" stroke="${r.kind === 'loops' ? blue : '#137f86'}" stroke-width="1.55" stroke-linejoin="round" d="${svgPath(
    p,
    (v) => 2 + ((v - x) / (X - x || 1)) * 58,
    (v) => 32 - ((v - y) / (Y - y || 1)) * 30,
  )}"/></svg>`;
}
function normalize(s) {
  return String(s)
    .toLowerCase()
    .replace(/[₀-₉]/g, (i) => i.charCodeAt(0) - 8320)
    .replace(/[–−\s-]/g, '');
}
function filterTable() {
  const state = searchState,
    q = normalize(state.q);
  filtered = allRecords.filter(
    (r) =>
      (!state.kind || r.kind === state.kind) &&
      (!state.material || r.material === state.material) &&
      (!state.source || state.source === r.provenance) &&
      (!q ||
        normalize(
          [
            r.material,
            r.formula,
            r.source,
            r.title,
            r.id,
            r.doi,
            r.method,
            r.conditions,
            r.citation,
            r.description,
            r.material === 'Hf0.5Zr0.5O2' ? 'HZO hafnia' : '',
            r.file ? 'PZT' : '',
          ].join(' '),
        ).includes(q)),
  );
  const size = 10,
    n = Math.max(1, Math.ceil(filtered.length / size)),
    p = (state.page = Math.min(state.page, n));
  const rec = filtered.slice((p - 1) * size, p * size);
  $('#num').textContent = filtered.length + ' of ' + allRecords.length + ' records';
  $('#outdb').disabled = !filtered.length;
  $('#results').innerHTML = rec.length
    ? rec
        .map(
          (r) =>
            `<tr data-id="${r.id}"><td>${thumbnail(r)}</td><td><button class="name">${esc(showFormula(r.material))}</button><small>${esc(r.title)}</small></td><td><span class="tag">${esc(r.method)}</span></td><td>${esc(r.conditions)}</td><td>${esc(r.source)}<small>${esc(r.provenance)}</small></td><td>${ib('view-' + r.id, 'View record ' + r.id, 'ChevronRight')}</td></tr>`,
        )
        .join('')
    : `<tr><td colspan="6" class="empty">No measurements match these filters.</td></tr>`;
  $$('#results tr[data-id]').forEach(
    (tr) => (tr.onclick = () => recordModal(rec.find((r) => r.id === tr.dataset.id))),
  );
  $('#pages').innerHTML =
    ib('prev', 'Previous page', 'ChevronLeft') +
    `<span>${p} / ${n}</span>` +
    ib('next', 'Next page', 'ChevronRight');
  $('#prev').disabled = p === 1;
  $('#next').disabled = p === n;
  for (let k of ['prev', 'next'])
    $('#' + k).onclick = () => {
      searchState.page += k === 'next' ? 1 : -1;
      filterTable();
      $('.filters').scrollIntoView({ block: 'start' });
    };
}
async function zipRecords() {
  let entries = filtered.slice(),
    data = { 'records.json': fflate.strToU8(JSON.stringify(entries, null, 2)) };
  const downloadable = entries.filter((r) => r.file);
  $('#outdb').disabled = true;
  toast('Preparing ' + entries.length + ' records…');
  try {
    for (const r of downloadable)
      data['pfm/' + r.file] = new Uint8Array(await getData('pfm/' + r.file, true));
    if (downloadable.length) data['pfm/index.json'] = fflate.strToU8(JSON.stringify(scans, null, 2));
    data['README.txt'] = fflate.strToU8(
      'Ferroelectric Atlas v0.1.0\nSelected records only. Retain the credits in records.json. Data and derivatives licensed under CC BY 4.0. https://creativecommons.org/licenses/by/4.0/\nMethods and original source links: ' +
        baseUrl +
        '#data-and-attribution\nThe PFM manifest describes the full collection. Only the selected binary assets are included.\n',
    );
    download('ferroelectric-atlas.zip', fflate.zipSync(data, { level: 2 }), 'application/zip');
  } catch (e) {
    showErr(e);
  } finally {
    if ($('#outdb')) $('#outdb').disabled = false;
  }
}
function renderDB(id) {
  const st = searchState;
  const select = (key, all, opts) =>
    drop(key, all, option('', all, st[key]) + opts.map(([v, l]) => option(v, l, st[key])).join(''));
  const choices = (k) => [...new Set(allRecords.map((r) => r[k]))].map((s) => [s, showFormula(s)]);
  view.innerHTML =
    heading(
      'Experimental Database',
      'Find measurements by material, technique or publication.',
      button('outdb', 'Export records', 'Download', 'primary'),
    ) +
    `<section class="panel database"><div class="filters">
 <label class="search">${icon('Search')}<input type="search" id="query" aria-label="Search database" placeholder="Search material, DOI or author" value="${esc(st.q)}"></label>
 ${select('kind', 'All techniques', Object.entries(kindName))}${select('material', 'All materials', choices('material'))}${select('source', 'All sources', choices('provenance'))}
 <button class="link" id="resetdb">Reset</button></div>
 <div class="inline spread resulthead"><b id="num"></b><small>Each row represents a measurement or a map.</small></div>
 <div class="scroll"><table class="dbtable"><thead><tr><th>Preview</th><th>Material &amp; series</th><th>Method</th><th>Conditions</th><th>Source</th><th></th></tr></thead><tbody id="results"></tbody></table></div>
 <div class="inline spread credits"><a href="${baseUrl}#data-and-attribution" target="_blank" rel="noopener">Sources &amp; licensing ${icon('ExternalLink', 15)}</a><div class="inline" id="pages"></div></div></section>`;
  $('#query').oninput = (e) => {
    st.q = e.target.value;
    st.page = 1;
    filterTable();
  };
  for (let k of ['kind', 'material', 'source'])
    $('#' + k).onchange = (e) => {
      st[k] = e.target.value;
      st.page = 1;
      filterTable();
    };
  $('#resetdb').onclick = () => {
    searchState = { q: '', kind: '', material: '', source: '', page: 1 };
    renderDB();
  };
  $('#outdb').onclick = () =>
    menu('Export filtered records', [
      [
        'Data package',
        `${filtered.length} records with data, sources and selected maps · ZIP`,
        'Download',
        zipRecords,
      ],
      [
        'Catalog',
        'Measurement metadata and source DOIs · CSV',
        'Table2',
        () =>
          csv('atlas-catalog', [
            [
              'ID',
              'Material',
              'Composition',
              'Title',
              'Technique',
              'Conditions',
              'Source',
              'DOI',
              'License',
              'Description',
            ],
            ...filtered.map((r) => [
              r.id,
              r.material,
              r.formula,
              r.title,
              r.method,
              r.conditions,
              r.source,
              r.doi,
              r.license,
              r.description,
            ]),
          ]),
      ],
      [
        'Structured data',
        'Curves and map metadata · JSON',
        'FileText',
        () => download('records.json', JSON.stringify(filtered, null, 2), 'application/json'),
      ],
    ]);
  filterTable();
  let rec = allRecords.find((r) => r.id === id);
  if (rec) recordModal(rec);
}
