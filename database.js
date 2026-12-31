'use strict';
let searchState = { q: '', kind: '', material: '', source: '', page: 1 },
  filtered = [];
const kindName = {
  loops: 'P–E loops',
  maps: 'PFM / AFM maps',
  grid: 'Spectroscopy grid',
  spec: 'Local PFM spectra',
  pv: 'P–V loops',
  ie: 'I–E traces',
  relative: 'Normalized P–E',
  pund: 'PUND traces',
  pr: 'Remanent response',
  archive: 'Digitized curves',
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
  const axes = (x, u, y, v) => ({
    xlabel: x + ' (' + u + ')',
    ylabel: y + ' (' + v + ')',
    xunit: u,
    yunit: v,
  });
  switch (r.kind) {
    case 'loops':
      return axes('Electric field', eunit, 'Polarization', punit);
    case 'ie':
      return axes('Electric field', eunit, 'Current', r.yUnit || 'mA');
    case 'pv':
      return axes('Voltage', 'V', 'Polarization', r.yUnit || punit);
    case 'spec':
      return axes('Bias', 'V', c === 'amplitude' ? 'Amplitude' : 'Phase', r.units[c]);
    case 'archive':
      return axes('Electric field', 'V/m', 'Polarization', 'source scale');
    case 'relative':
      return axes('Electric field', eunit, 'Polarization', r.yUnit);
    case 'pund':
      return axes('Electric field', eunit, 'PUND response', r.yUnit);
    case 'pr':
      return axes('Electric field', 'source scale', 'Remanent response', 'source scale');
    default:
      return {};
  }
}
function vectorNav(r) {
  if (!r.gridIndex) return '';
  const series = localSpectra.filter((l) => l.gridIndex && l.material === r.material && l.doi === r.doi);
  const items = series.filter((l) => l.laser === r.laser);
  return `<div class="inline vector-nav">${drop('vectorSite', 'Grid location', items.map((l) => option(l.id, 'Grid (' + l.gridIndex.join(', ') + ')', r.id)).join(''))}
  ${series
    .filter((l) => l.seriesId === r.seriesId)
    .map(
      (l) =>
        `<button data-rec="${l.id}" aria-pressed="${l === r}" class="btn sm ${l === r ? 'primary' : ''}">${esc(l.laser)}</button>`,
    )
    .join('')}</div>`;
}
function recordModal(r) {
  if (r.bundle && !r.points && !r.amplitude) {
    modal(labelOf(r), '<p id="loadingRecord">Loading full measurement…</p>');
    const pending = $('#loadingRecord');
    hydrate(r)
      .then(() => {
        if (pending.isConnected && dialog.open) recordModal(r);
      })
      .catch((err) => {
        if (pending.isConnected) pending.textContent = err.message;
      });
    return;
  }
  let isMap = r.kind === 'maps',
    isGrid = r.kind === 'grid',
    isSpec = r.kind === 'spec',
    inside = ['maps', 'grid', 'loops'].includes(r.kind);
  const extra = r.seriesId
    ? allRecords.filter(
        (l) => l.id !== r.id && l.seriesId === r.seriesId && l.doi === r.doi && l.kind !== r.kind,
      )
    : [];
  modal(
    labelOf(r),
    `<div class="inline spread dialogbar"><span class="tag">${esc(r.method)}</span><div class="actions">${button('getRecord', 'Download', 'Download', 'sm')}${inside ? button('openRec', r.kind === 'loops' ? 'Open analyzer' : 'Open PFM Studio', r.kind === 'loops' ? 'Activity' : 'Microscope', 'sm primary') : ''}</div></div>
 ${vectorNav(r)}
 ${isMap ? `<img class="fullscan" alt="${esc(r.title)}">` : isGrid ? `<p>3,600 local loops · 96 bias steps per location. Open PFM Studio to explore the grid.</p>` : `<div id="mini" class="plot"></div>${isSpec ? '<div id="phasechart" class="plot"></div>' : ''}`}
 <p>${esc(r.description)}</p>
 ${rows([
   ['Material', esc(showFormula(r.material))],
   ['Composition', esc(showFormula(r.formula))],
   ['Conditions', esc(r.conditions)],
   ['Provenance', esc(r.provenance)],
   ['Source', ext(r.url, r.source)],
   ['Reference', ext('https://doi.org/' + r.doi, r.citation || r.doi)],
   ...(r.originalUrl && r.originalUrl !== r.url && !r.originalUrl.startsWith('https://doi.org/')
     ? [['Original file', ext(r.originalUrl, 'Open source file')]]
     : []),
   ['Figure / input', esc(r.figure || r.variable)],
   ['License', ext(r.licenseUrl, r.license)],
   ['DOI', ext('https://doi.org/' + r.doi, r.doi)],
   ...(r.credit ? [['Credit', esc(r.credit)]] : []),
   ...(r.quality ? [['Scale / quality', esc(r.quality)]] : []),
   ...(r.pointCount ? [['Points', r.pointCount]] : []),
   ['Citations', '<a href="references.bib?v=0.4.0" download>Download BibTeX</a>'],
   ['Record ID', esc(r.id)],
 ])}
 ${extra.length ? `<h3>Related measurements</h3><small>Same study and material series. Measurement locations may differ.</small><div class="related">${extra.map((l) => `<button class="link" data-rec="${l.id}">${esc(l.title)} ${icon('ExternalLink', 14)}</button>`).join('')}</div>` : ''}
 <button class="link" id="copylink">${icon('Link2', 16)} Copy record link</button>`,
    'record',
  );
  if (isMap) populateImage($('.fullscan', dialog), r).catch(showErr);
  if (r.gridIndex)
    $('#vectorSite').onchange = (e) => recordModal(localSpectra.find((l) => l.id === e.target.value));
  if (inside) $('#openRec').onclick = () => openRecord(r);
  $('#getRecord').onclick = () => {
    if (isMap) {
      mapBytes(r)
        .then((bytes) => download(r.file, bytes, 'image/png'))
        .catch(showErr);
    } else if (isGrid) downloadGrid();
    else if (isSpec)
      csv(r.id, [
        ['Channel', 'Bias (V)', 'Response', 'Unit', 'DOI', 'Source', 'License', 'Credit'],
        ...['amplitude', 'phase'].flatMap((k) =>
          r[k].map(([x, y]) => [k, x, y, r.units[k], r.doi, r.url, r.licenseUrl, r.credit || r.citation]),
        ),
      ]);
    else if (r.kind === 'loops') saveLoops([r]);
    else
      csv(r.id, [
        [chartType(r).xlabel, chartType(r).ylabel, 'DOI', 'Source', 'License', 'Credit'],
        ...r.points.map((p) => [...p, r.doi, r.url, r.licenseUrl, r.credit || r.citation]),
      ]);
  };
  if (!isGrid && !isMap) {
    chart($('#mini'), [{ points: isSpec ? r.amplitude : r.points, color: blue }], chartType(r, 'amplitude'));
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
  if (r.pack) return `<img class="thumb" data-preview="${r.id}" alt="">`;
  if (r.preview) {
    const d = r.preview
      .match(/.{4}/g)
      .map(
        (t, i) =>
          (i ? 'L' : 'M') +
          (2 + (parseInt(t.slice(0, 2), 16) * 58) / 255).toFixed(1) +
          ' ' +
          (32 - (parseInt(t.slice(2), 16) * 30) / 255).toFixed(1),
      )
      .join('');
    return `<svg class="spark" aria-hidden="true" width="62" height="34" viewBox="0 0 62 34"><path fill="none" stroke="${r.kind === 'loops' ? blue : '#137f86'}" stroke-width="1.55" stroke-linejoin="round" d="${d}"/></svg>`;
  }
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
const searchIndex = new WeakMap();
function recordKey(r) {
  if (!searchIndex.has(r)) {
    searchIndex.set(
      r,
      searchKey(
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
          r.file && !r.pack ? 'PZT' : '',
          r.channel,
          r.provenance,
          r.figure,
          r.year,
          r.quality,
          r.loopType,
          studyLookup.get(r.doi.toLowerCase()),
          r.license,
        ].join(' '),
      ),
    );
  }
  return searchIndex.get(r);
}
function filterTable() {
  const state = searchState,
    q = state.q.trim().toLowerCase(),
    matches = searchTerms(q);
  const exactDOI = collection.groups.has(q);
  filtered = dbRows.filter(
    (r) =>
      (!state.kind || r.kind === state.kind) &&
      (!state.material || r.material === state.material) &&
      (!state.source || state.source === r.source) &&
      (!q || (exactDOI ? r.doi.toLowerCase() === q : matches(recordKey(r)))),
  );
  const size = 10,
    n = Math.max(1, Math.ceil(filtered.length / size)),
    p = (state.page = Math.min(state.page, n));
  const rec = filtered.slice((p - 1) * size, p * size);
  $('#num').textContent = filtered.length + ' of ' + dbRows.length + ' records';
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
  $$('img[data-preview]').forEach((im) =>
    populateImage(
      im,
      rec.find((r) => r.id === im.dataset.preview),
      true,
    ).catch(() => {
      im.alt = 'Preview unavailable';
    }),
  );
  renderPages(p, n, filterTable);
}
function renderPages(p, n, refresh) {
  $('#pages').innerHTML =
    ib('prev', 'Previous page', 'ChevronLeft') +
    `<span>${p} / ${n}</span>` +
    ib('next', 'Next page', 'ChevronRight');
  $('#prev').disabled = p === 1;
  $('#next').disabled = p === n;
  for (let k of ['prev', 'next'])
    $('#' + k).onclick = () => {
      searchState.page += k === 'next' ? 1 : -1;
      refresh();
      $('.filters').scrollIntoView({ block: 'start' });
    };
}
async function zipRecords() {
  let entries = filtered.slice(),
    data = {};
  const downloadable = entries.filter((r) => r.file);
  $('#outdb').disabled = true;
  toast('Preparing ' + entries.length + ' records…');
  try {
    await Promise.all(entries.map(hydrate));
    data['records.json'] = fflate.strToU8(JSON.stringify(entries.map(rawRecord)));
    for (const r of downloadable) data['pfm/' + r.file] = await mapBytes(r);
    if (downloadable.length)
      data['pfm/index.json'] = fflate.strToU8(JSON.stringify(downloadable.map(rawRecord), null, 2));
    data['README.txt'] = fflate.strToU8(
      'Ferroelectric Atlas ' +
        $('#version').textContent +
        '\nRetain the attribution, source links and licensing terms for each selected record in records.json. Cite the original datasets and publications. Indicate changes.\nMethods and provenance: ' +
        baseUrl +
        '/tree/main/scripts/expansion\nPFM PNGs are processed previews. Use source files for original precision. Native and digitized axes require verification before quantitative comparison.\n',
    );
    download('ferroelectric-atlas.zip', fflate.zipSync(data, { level: 2 }), 'application/zip');
  } catch (e) {
    showErr(e);
  } finally {
    if ($('#outdb')) $('#outdb').disabled = !filtered.length;
  }
}
const emptySearch = () => ({ q: '', kind: '', material: '', source: '', page: 1 });
let dbRows = [],
  dbMode = '';
function dbTabs() {
  return `<div class="dbtabs">${[
    ['', 'Measurements', allRecords.length],
    ['archive', 'Digitized archive', collection.archive.length],
    ['studies', 'Studies', studies.length],
  ]
    .map(
      ([key, label, n]) =>
        `<a href="#database${key ? '/' + key : ''}" ${dbMode === key ? 'aria-current="page"' : ''}>${label} <span>${n.toLocaleString('en-US')}</span></a>`,
    )
    .join('')}</div>`;
}
function renderDB(id, encodedSource) {
  // Overview links always open the complete category, independent of past filters.
  if (
    id === 'kind' &&
    (['all', 'archive', 'studies'].includes(encodedSource) ||
      allRecords.some((r) => r.kind === encodedSource))
  ) {
    dbMode = ['archive', 'studies'].includes(encodedSource) ? encodedSource : '';
    searchState = { ...emptySearch(), kind: dbMode || encodedSource === 'all' ? '' : encodedSource };
    id = dbMode;
  }
  if (id === 'doi' && encodedSource) {
    const ref = studies.find((s) => encodeURIComponent(s.doi) === encodedSource && (s.records || s.archive));
    if (ref) {
      dbMode = ref.archive ? 'archive' : '';
      searchState = { ...emptySearch(), q: ref.doi };
      id = dbMode;
    }
  }
  const mode =
    id === 'studies'
      ? 'studies'
      : id === 'archive' || collection.archive.some((r) => r.id === id)
        ? 'archive'
        : '';
  if (dbMode !== mode) {
    dbMode = mode;
    searchState = emptySearch();
  }
  if (mode === 'studies') return renderStudies();
  dbRows = mode === 'archive' ? collection.archive : allRecords;

  const st = searchState;
  const select = (key, all, opts) =>
    drop(key, all, option('', all, st[key]) + opts.map(([v, l]) => option(v, l, st[key])).join(''));
  const choices = (k) =>
    [...new Set(dbRows.map((r) => r[k]))].sort((a, b) => a.localeCompare(b)).map((s) => [s, showFormula(s)]);
  view.innerHTML = `<section class="panel database">${dbTabs()}
 ${mode === 'archive' ? '<p class="dbnote">Starrydata digitizations retain their source coordinates. Polarization units need verification. These curves are excluded from the P–E analyzer.</p>' : ''}
 <div class="filters">
 <label class="search">${icon('Search')}<input type="search" id="query" aria-label="Search database" placeholder="Search material, DOI or author" value="${esc(st.q)}"></label>
 ${select(
   'kind',
   'All techniques',
   Object.entries(kindName).filter(([key]) => dbRows.some((l) => l.kind === key)),
 )}${select('material', 'All materials', choices('material'))}${select('source', 'All sources', choices('source'))}
 <button class="link" id="resetdb">Reset</button>${button('outdb', 'Export records', 'Download', 'sm primary')}</div>
 <div class="inline spread resulthead"><b id="num"></b><small>One row per trace, map channel or spectroscopy grid.</small></div>
 <div class="scroll"><table class="dbtable"><thead><tr><th>Preview</th><th>Material &amp; series</th><th>Method</th><th>Conditions</th><th>Source</th><th></th></tr></thead><tbody id="results"></tbody></table></div>
 <div class="inline spread credits"><a href="#sources">Sources &amp; credits</a><div class="inline" id="pages"></div></div></section>`;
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
    renderDB(dbMode);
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
              'License URL',
              'Source URL',
              'Reference',
              'Credit',
              'Original URL',
              'Quality',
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
              r.licenseUrl,
              r.url,
              r.citation,
              r.credit,
              r.originalUrl,
              r.quality,
              r.description,
            ]),
          ]),
      ],
      [
        'Structured data',
        'Curves and map metadata · JSON',
        'FileText',
        async () => {
          const entries = filtered.slice();
          try {
            await Promise.all(entries.map(hydrate));
            download('records.json', JSON.stringify(entries.map(rawRecord)), 'application/json');
          } catch (err) {
            showErr(err);
          }
        },
      ],
    ]);
  filterTable();
  let rec = dbRows.find((r) => r.id === id);
  if (rec) recordModal(rec);
}

let studies = [];
const studyLookup = new Map();
function buildStudies() {
  const byDOI = new Map(collection.external.map((s) => [s.doi.toLowerCase(), s]));
  for (const [key, entries] of collection.groups) {
    const r = entries[0],
      ref = byDOI.get(key);
    const archive = entries.filter((e) => e.kind === 'archive').length;
    byDOI.set(key, {
      ...ref,
      doi: r.doi,
      title: ref?.title || r.citation,
      authors: ref?.authors || r.source,
      url: ref?.url || 'https://doi.org/' + r.doi,
      source: ref?.source || r.source,
      year: ref?.year || r.year,
      license: ref?.license || (r.source === 'NIMS Starrydata' ? 'CC BY 4.0 (digitization only)' : r.license),
      archive,
      records: entries.length - archive,
      materials: [...new Set(entries.map((e) => e.material))].join(', '),
    });
  }
  for (const [key, ref] of byDOI) studyLookup.set(key, [ref.authors, ref.title].join(' '));
  studies = [...byDOI.values()].sort(
    (a, b) =>
      (b.records || 0) - (a.records || 0) ||
      (b.archive || 0) - (a.archive || 0) ||
      (b.year || 0) - (a.year || 0),
  );
}
function renderStudies() {
  view.innerHTML = `<section class="panel database">${dbTabs()}
 <p class="dbnote">Each entry represents a source DOI. External entries link to the repository only. Check its terms before reusing data.</p>
 <div class="filters studyfilters"><label class="search">${icon('Search')}<input type="search" id="query" aria-label="Search studies" placeholder="Search by title, author, material or DOI" value="${esc(searchState.q)}"></label>
 ${drop(
   'coverage',
   'Availability',
   [
     ['', 'All sources'],
     ['records', 'Measurements'],
     ['archive', 'Digitized archive'],
     ['external', 'External only'],
   ]
     .map(([v, k]) => option(v, k, searchState.kind))
     .join(''),
 )}
 <button class="link" id="resetdb">Reset</button><button id="studyCSV" class="btn sm primary">${icon('Download', 16)}Export index</button></div>
 <div class="resulthead"><b id="num"></b></div>
 <div id="studylist"></div>
 <div class="inline spread credits"><a href="#sources">Sources &amp; credits</a><div class="inline" id="pages"></div></div></section>`;
  const refresh = () => {
    const matches = searchTerms(searchState.q),
      kind = searchState.kind;
    const hits = studies.filter(
      (r) =>
        (!kind || (kind === 'external' ? !r.records && !r.archive : r[kind])) &&
        matches(searchKey([r.title, r.authors, r.doi, r.source, r.year, r.materials, r.license].join(' '))),
    );
    const n = Math.max(1, Math.ceil(hits.length / 10)),
      p = (searchState.page = Math.min(n, searchState.page));
    $('#num').textContent = hits.length + ' of ' + studies.length + ' studies';
    $('#studyCSV').disabled = !hits.length;
    $('#studyCSV').onclick = () =>
      csv('atlas-studies', [
        ['DOI', 'Title', 'Authors', 'Year', 'Source', 'License note', 'URL', 'Measurements', 'Digitized'],
        ...hits.map((r) => [
          r.doi,
          r.title,
          r.authors,
          r.year,
          r.source,
          r.license,
          r.url,
          r.records || 0,
          r.archive || 0,
        ]),
      ]);
    $('#studylist').innerHTML =
      hits
        .slice(10 * (p - 1), 10 * p)
        .map(
          (r) => `<article class="studyrow"><div><strong>${ext(r.url, r.title)}</strong>
 <small>${esc([r.authors, r.year].filter(Boolean).join(' · '))}</small><small>${esc(r.doi)} · ${esc(r.license)}</small></div><div>
 ${r.records ? `<button data-doi="${esc(r.doi)}" class="btn sm">${r.records} measurement${r.records === 1 ? '' : 's'} ${icon('ChevronRight', 16)}</button>` : ''}
 ${r.archive ? `<button data-doi="${esc(r.doi)}" data-archive class="btn sm">${r.archive} digitized ${icon('ChevronRight', 16)}</button>` : ''}
 ${r.archive || r.records ? '' : '<span class="tag">External only</span>'}</div></article>`,
        )
        .join('') || '<div class="empty">No studies match these filters.</div>';
    $$('[data-doi]').forEach(
      (b) =>
        (b.onclick = () => {
          dbMode = b.hasAttribute('data-archive') ? 'archive' : '';
          searchState = { ...emptySearch(), q: b.dataset.doi };
          route('database' + (dbMode ? '/archive' : ''));
        }),
    );
    renderPages(p, n, refresh);
  };
  $('#query').oninput = (e) => {
    searchState.q = e.target.value;
    searchState.page = 1;
    refresh();
  };
  $('#coverage').onchange = (e) => {
    searchState.kind = e.target.value;
    searchState.page = 1;
    refresh();
  };
  $('#resetdb').onclick = () => {
    searchState = emptySearch();
    renderStudies();
  };
  refresh();
}
