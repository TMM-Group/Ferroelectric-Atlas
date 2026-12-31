'use strict';

const groupSite = 'https://tmm-group.github.io/';
const atlasSite = groupSite + 'Ferroelectric-Atlas/';
const contactEmail = 'gtang@bit.edu.cn';
const starryRelease = 'https://github.com/starrydata/starrydata_datasets/releases/download/data-20261230/';
const doiOf = (url) => url.replace('https://doi.org/', '');

function dataSources() {
  const byDOI = (doi) => loops.find((r) => r.doi.toLowerCase() === doi.toLowerCase());
  const pzt = byDOI('10.1007/s00339-018-2203-3'),
    bnt = byDOI('10.2298/PAC1602073C'),
    hzo = byDOI('10.1038/s41467-023-37560-3'),
    dma = byDOI('10.1038/s41467-023-38590-7');
  return [
    {
      name: 'NIMS Starrydata',
      material: 'Doped PZT and BNT–KNN ceramics',
      description:
        '24 PZT and 10 BNT–KNN loops digitized from published plots. Atlas converts the axes to kV/cm and μC/cm². Cite Starrydata and the paper for the material you use.',
      links: [
        ['Katsura et al. (2025) · Starrydata', '10.1080/27660400.2025.2506976'],
        ['Bochenek & Niemiec (2018) · PZT', pzt.doi],
        ['Chandrasekhar & Kumar (2016) · BNT–KNN', bnt.doi],
      ],
      files: ['Curves', 'Samples', 'Papers'].map((label) => [
        label + ' · CSV.gz',
        starryRelease + 'PiezoelectricMaterials_' + label.toLowerCase() + '.csv.gz',
      ]),
      origin:
        ext(pzt.url, 'Starrydata project') +
        ' · ' +
        ext(
          'https://github.com/starrydata/starrydata_datasets/releases/tag/data-20261230',
          'Snapshot data-20261230',
        ),
    },
    {
      name: 'Shi et al. · Source Data',
      material: 'Hf₀.₅Zr₀.₅O₂ thin films',
      description:
        '15 P–E loops, 2 I–E traces and 2 local PFM measurements from the authors’ workbook. Atlas converts the electric field from MV/cm to kV/cm.',
      links: [[hzo.citation, hzo.doi]],
      files: [['Workbook · XLSX', hzo.url]],
    },
    {
      name: 'Ding et al. · Source Data',
      material: 'DMAGeI₃ single crystals',
      description:
        '6 P–E loops, 8 P–V sweeps and 1 lateral PFM measurement from the authors’ archive. Atlas keeps voltage and field measurements in separate tables.',
      links: [[dma.citation, dma.doi]],
      files: [['Source data · ZIP', dma.url]],
    },
    {
      name: 'Agar et al. · Zenodo',
      material: scans.material + ' thin film',
      description:
        '8 PFM maps, 3 topography maps and a separate grid of 3,600 local spectra. Atlas scales each map to 8-bit grayscale. The authors’ MATLAB file matches the Zenodo deposit.',
      links: [
        ['Agar et al., Zenodo v0.2 (2018)', scans.doi],
        ['Agar et al., Nature Communications 10, 4809 (2019)', doiOf(scans.paperUrl)],
      ],
      files: [['Data.mat · 91.3 MB', scans.originalFile]],
    },
  ];
}
function sourceRow(source) {
  return `<article class="source-row">
    <div>
      <h3>${esc(source.name)}</h3>
      <p><strong>${esc(source.material)}.</strong> ${esc(source.description)}</p>
      <ul>${source.links.map(([title, doi]) => `<li>${esc(title)} ${ext('https://doi.org/' + doi, doi)}</li>`).join('')}</ul>
      ${source.origin ? `<small>${source.origin}</small>` : ''}
    </div>
    <div class="source-files">${source.files.map(([label, url]) => `<a class="btn sm" href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="Download ${esc(label)} from ${esc(source.name)}">${icon('Download', 16)}${esc(label)}</a>`).join('')}</div>
  </article>`;
}
// The project credits refer to hosted measurements, digitizations and citations
// separately. A digitization is credited to both the paper and Starrydata.
function creditGroups() {
  const groups = new Map();
  for (const study of studies) {
    const rows = collection.groups.get(study.doi.toLowerCase()) || [];
    const provider = !rows.length
      ? 'External references'
      : rows[0].source === 'NIMS Starrydata'
        ? 'NIMS Starrydata'
        : study.source.split(' · ')[0];
    if (!groups.has(provider)) groups.set(provider, []);
    const kinds = [...new Set(rows.map((r) => kindName[r.kind]))];
    const key = searchKey(
      [
        provider,
        study.title,
        study.source,
        study.authors,
        study.year,
        study.materials,
        study.doi,
        study.license,
        ...kinds,
      ].join(' '),
    );
    groups.get(provider).push({ study, key, kinds });
  }
  return groups;
}
function creditEntry({ study: s, kinds }) {
  const measure = s.records || s.archive;
  const action = measure
    ? `<a class="credit-jump" href="#database/doi/${encodeURIComponent(s.doi)}">${measure} ${s.archive ? 'digitized' : measure === 1 ? 'record' : 'records'} ${icon('ChevronRight', 14)}</a>`
    : '';
  const subtitle = measure
    ? [showFormula(s.materials), kinds.join(', ')].filter(Boolean).join(' · ')
    : s.source;
  return `<article class="credit-entry" data-credit="${esc(s.doi)}">
    <div class="credit-meta"><strong>${esc(subtitle)}</strong>${action}</div>
    <div class="credit-title">${ext(s.url, s.title)}</div>
    <small>${esc(s.authors)} (${esc(s.year)})</small>
    <small>${ext('https://doi.org/' + s.doi, s.doi)} · ${esc(s.license)}</small>
  </article>`;
}
function wireCredits() {
  const groups = creditGroups(),
    search = $('#searchCredits'),
    container = $('#creditGroups');
  const describe = {
    Zenodo: 'PZT, BaTiO₃, BiFeO₃ and other PFM maps, local spectra and sweeps',
    'University of Bath Research Data Archive': 'Porous PZT ceramics · field sweeps',
    'Mendeley Data': 'Pb(Zr,Sn)O₃ voltage series and NBST–LMT storage',
    'Nature Communications': 'Source Data workbooks · switching, storage and local spectra',
    'University of Minho': 'La-doped HfO₂ · voltage sweeps',
    'NIMS Starrydata': 'Digitized from published plots · cite Starrydata and the original paper',
    DataverseNL: 'BiFeO₃ ferroelastic domains · CC0',
    'DIGITAL.CSIC': 'Aurivillius films · remanent response',
    'External references': 'Links only · no measurements hosted here',
  };
  const plural = (n, noun) => n.toLocaleString('en-US') + ' ' + noun + (n === 1 ? '' : 's');
  function refresh() {
    const q = search.value.trim(),
      match = searchTerms(q);
    let total = 0;
    const sections = [];
    for (const [name, items] of groups) {
      const hits = q ? items.filter((item) => match(item.key)) : items;
      if (!hits.length) continue;
      total += hits.length;
      const records = hits.reduce((n, { study }) => n + (study.records || 0), 0);
      const archive = hits.reduce((n, { study }) => n + (study.archive || 0), 0);
      const counts = [
        records ? plural(records, 'record') : '',
        archive ? archive + ' digitized' : '',
        plural(hits.length, 'DOI'),
      ]
        .filter(Boolean)
        .join(' · ');
      sections.push(`<details class="credit-group"${q ? ' open' : ''}>
        <summary><div><b>${esc(name)}</b><small>${esc(describe[name] || '')}</small></div>
        <span>${counts}</span>${icon('ChevronDown', 18)}</summary>
        ${hits.map(creditEntry).join('')}
      </details>`);
    }
    $('#creditHits').textContent = total + ' / ' + studies.length;
    container.innerHTML =
      sections.join('') || '<p class="credit-empty">No matching studies. Try a material, author or DOI.</p>';
  }
  search.oninput = refresh;
  refresh();
}

function renderSources() {
  const version = $('#version').textContent;
  const citation = `Tang Materials Modeling Group. Ferroelectric Atlas (${version}) [software]. Beijing Institute of Technology. ${atlasSite}`;
  const thanks = `We acknowledge the Tang Materials Modeling Group at Beijing Institute of Technology for providing Ferroelectric Atlas (${atlasSite}), which we used to analyze ferroelectric measurements.`;
  view.innerHTML = `<div class="sources-grid">
    <section class="panel source-list">
      <div class="sources-intro">
        <div class="inline spread">
          <h2>${icon('Database', 21)}Data sources</h2>
          <a class="btn sm" id="bibtex" href="references.bib?v=0.4.0" download="ferroelectric-atlas.bib">${icon('FileDown', 17)}BibTeX</a>
        </div>
        <p><a href="#database">${allRecords.length.toLocaleString('en-US')} measurements</a> · <a href="#database/archive">${collection.archive.length} digitized curves</a> · <a href="#database/studies">${studies.length} DOIs</a></p>
        <label class="search credit-search">${icon('Search', 18)}<input id="searchCredits" type="search" aria-label="Search data sources" placeholder="Search source, material, author or DOI"><span id="creditHits" role="status"></span></label>
      </div>
      <div id="creditGroups"></div>
      <details class="original-downloads"><summary>Original file downloads ${icon('ChevronDown', 18)}</summary>
      ${dataSources().map(sourceRow).join('')}
      </details>
      <div class="inline refs source-notes">${ext(baseUrl + '/tree/main/scripts/loops', 'Curve extraction')}${ext(baseUrl + '/tree/main/scripts/pfm', 'Map preparation')}${ext(baseUrl + '/tree/main/scripts/expansion', 'Processing and checksums')}</div>
    </section>
    <aside class="source-aside">
      <section class="panel">
        <h2>${icon('BookMarked', 21)}Cite the platform</h2>
        <p id="citation">${esc(citation)}</p>
        <button class="link" data-copy="citation">${icon('Copy', 16)}Copy citation</button>
        <h3>Suggested acknowledgment</h3>
        <p id="thanks">${esc(thanks)}</p>
        <button class="link" data-copy="thanks">${icon('Copy', 16)}Copy acknowledgment</button>
      </section>
      <section class="panel">
        <h2>${icon('BookOpen', 21)}Cite the data</h2>
        <p>Credit the original authors, link the license and describe your changes. Hosted records use ${ext('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')} or ${ext('https://creativecommons.org/publicdomain/zero/1.0/', 'CC0')}.</p>
        <p>For digitized curves, cite both ${ext('https://doi.org/10.1080/27660400.2025.2506976', 'NIMS Starrydata')} and the original paper. The data license covers the digitization. Check the original figures before interpreting archive units.</p>
      </section>
      <section class="panel" id="contact">
        <h2>${icon('Link2', 21)}Contact</h2>
        <p><strong>Tang Materials Modeling Group</strong><br>Beijing Institute of Technology</p>
        <a href="mailto:${contactEmail}">${contactEmail}</a>
        ${ext(groupSite, 'TMM Group website')}
        ${ext(baseUrl, 'Ferroelectric Atlas on GitHub')}
      </section>
    </aside>
  </div>`;
  wireCredits();
  $$('[data-copy]').forEach(
    (el) =>
      (el.onclick = async () => {
        const textEl = $('#' + el.dataset.copy);
        try {
          await navigator.clipboard.writeText(textEl.textContent);
          toast(el.dataset.copy === 'thanks' ? 'Acknowledgment copied.' : 'Citation copied.');
        } catch {
          const range = document.createRange();
          range.selectNodeContents(textEl);
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          toast('Text selected. Use your device’s Copy command.');
        }
      }),
  );
}
