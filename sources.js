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
function renderSources() {
  const version = $('#version').textContent;
  const citation = `Tang Materials Modeling Group. Ferroelectric Atlas (${version}) [software]. Beijing Institute of Technology. ${atlasSite}`;
  const thanks = `We acknowledge the Tang Materials Modeling Group at Beijing Institute of Technology for providing Ferroelectric Atlas (${atlasSite}), which we used to analyze ferroelectric measurements.`;
  view.innerHTML = `<div class="sources-grid">
    <section class="panel source-list">
      <div class="sources-intro">
        <div class="inline spread">
          <h2>${icon('Database', 21)}Original data</h2>
          <a class="btn sm" id="bibtex" href="references.bib" download="ferroelectric-atlas.bib">${icon('FileDown', 17)}BibTeX</a>
        </div>
        <p>We thank the authors and data repositories for sharing their measurements. Cite the original sources and describe changes. Retain attribution and the license link for ${ext('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')} records. Some images carry a ${ext('https://creativecommons.org/publicdomain/zero/1.0/', 'CC0')} dedication.</p>
        <p>Browse <a href="#database/studies">${studies.length} source DOIs</a> with access and license notes. Export <a href="#database">${allRecords.length.toLocaleString('en-US')} measurement records</a> or explore <a href="#database/archive">${collection.archive.length} digitized curves</a> with unverified polarization units.</p>
      </div>
      <div class="source-notes expanded-sources"><h3>Expanded collections</h3><p>Includes field and voltage sweeps, PUND, switching spectroscopy and PFM channels. Select a study to see its available measurements and original files.</p><div class="inline refs"><a class="btn sm" href="#database/studies">Study index ${icon('ChevronRight', 16)}</a>${ext(baseUrl + '/tree/main/scripts/expansion', 'Processing and checksums')}</div><h3>Original collections</h3></div>
      ${dataSources().map(sourceRow).join('')}
      <div class="inline refs source-notes">${ext(baseUrl + '/tree/main/scripts/loops', 'Curve extraction')}${ext(baseUrl + '/tree/main/scripts/pfm', 'Map preparation')}</div>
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
      <section class="panel" id="contact">
        <h2>${icon('Link2', 21)}Contact</h2>
        <p><strong>Tang Materials Modeling Group</strong><br>Beijing Institute of Technology</p>
        <a href="mailto:${contactEmail}">${contactEmail}</a>
        ${ext(groupSite, 'TMM Group website')}
        ${ext(baseUrl, 'Ferroelectric Atlas on GitHub')}
      </section>
    </aside>
  </div>`;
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
