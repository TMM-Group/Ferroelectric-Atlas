'use strict';
const $ = (q, base = document) => base.querySelector(q),
  $$ = (q, base = document) => [...base.querySelectorAll(q)];
const esc = (t) =>
  String(t ?? '').replace(
    /[<>&"']/g,
    (b) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[b],
  );
const icon = (name, size = 19) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
const button = (id, label, ic, cls = '') =>
  `<button type="button" class="btn ${cls}" id="${id}">${ic ? icon(ic) : ''}${label}</button>`;
const ib = (id, label, ic) =>
  `<button class="iconbtn" type="button" id="${id}" aria-label="${label}" title="${label}">${icon(ic)}</button>`;
const option = (id, name, choice) =>
  `<option value="${esc(id)}" ${String(id) === String(choice) ? 'selected' : ''}>${esc(name)}</option>`;
const drop = (id, title, opts) =>
  `<atlas-select class="select"><select id="${id}" aria-label="${title}">${opts}</select>${icon('ChevronDown', 17)}</atlas-select>`;
const fileActions = (map = false) =>
  `<div class="actions fileactions">
    <button class="btn sm" type="button" id="${map ? 'outmap' : 'export'}" aria-label="Export" title="Export">${icon('Download')}<span>Export</span></button>
    <button class="btn sm primary" type="button" id="${map ? 'inmap' : 'import'}" aria-label="Import ${map ? 'image' : 'data'}" title="Import ${map ? 'image' : 'data'}">${icon('Upload')}<span>Import${map ? ' image' : ' data'}</span></button></div>`;
const ext = (url, label) =>
  `<a target="_blank" rel="noopener noreferrer" href="${esc(url)}">${esc(label)} ${icon('ExternalLink', 14)}</a>`;
const number = (x, n = 2) =>
  Number.isFinite(x)
    ? (x !== 0 && (Math.abs(x) < 0.5 * 10 ** -n || Math.abs(x) >= 1e6)
        ? x.toExponential(2)
        : x.toFixed(n)
      ).replace(/^-/, '−')
    : '—';
const baseUrl = 'https://github.com/TMM-Group/Ferroelectric-Atlas';
const showFormula = (t) =>
  String(t || '')
    .replace('BaTiO3', 'BaTiO₃')
    .replace('BiFeO3', 'BiFeO₃')
    .replace('PbI4', 'PbI₄')
    .replace('HfO2', 'HfO₂')
    .replace('DMAGeI3', 'DMAGeI₃')
    .replace('Hf0.5Zr0.5O2', 'Hf₀.₅Zr₀.₅O₂');
const labelOf = (r) =>
  r.local
    ? r.title
    : `${showFormula(r.material)} · ${r.title.replace('Temperature series · ', '').replace('Frequency series · ', '')}`;
const uid = () => `local-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
const dialog = $('#dialog'),
  view = $('#view');
let loops = [],
  images = [],
  scans,
  beps,
  allRecords = [],
  currents = [],
  localSpectra = [],
  ownLoops = [],
  ownImages = [],
  activeRoute = '',
  toaster;
function toast(message) {
  let el = $('#toast');
  el.textContent = message;
  el.classList.add('on');
  clearTimeout(toaster);
  toaster = setTimeout(() => el.classList.remove('on'), 3700);
}
function modal(title, content, cls = '') {
  dialog.className = cls;
  dialog.innerHTML = `<div class="dialoghead"><h2 id="dialogTitle">${esc(title)}</h2>${ib('dismiss', 'Close', 'X')}</div><div class="inside">${content}</div>`;
  $('#dismiss').onclick = () => dialog.close();
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) {
    const b = dialog.getBoundingClientRect();
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
      dialog.close();
  }
});
const rows = (list) =>
  `<dl class="facts">${list
    .filter((x) => x[1] !== undefined && x[1] !== null && x[1] !== '')
    .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`)
    .join('')}</dl>`;
const notice = (texts) =>
  texts?.length
    ? `<div class="notice">${icon('Info', 17)}<div>${texts.map((s) => `<div>${esc(s)}</div>`).join('')}</div></div>`
    : '';
function download(filename, content, mime = 'text/plain;charset=utf-8') {
  const a = document.createElement('a'),
    url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type: mime }));
  a.href = url;
  a.download = filename.replace(/[\\/:*?"<>|]/g, '-');
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function csv(name, data) {
  const serialized = data
    .map((r) =>
      r
        .map((x) => {
          if (x === null || x === undefined || (typeof x === 'number' && !Number.isFinite(x))) return '';
          if (typeof x === 'number') return x;
          let s = String(x);
          if (/^\s*[=+\-@]/.test(s)) s = "'" + s;
          return '"' + s.replace(/"/g, '""') + '"';
        })
        .join(','),
    )
    .join('\r\n');
  download(name + '.csv', '\ufeff' + serialized, 'text/csv;charset=utf-8');
}
function saveCanvas(el, name) {
  el.toBlob((blob) => {
    if (blob) download(name + '.png', blob);
    else toast('Image export failed.');
  });
}
function menu(title, opts) {
  modal(
    title,
    `<div class="choice">${opts.map(([name, detail, ic], i) => `<button data-choice="${i}">${icon(ic, 22)}<span><strong>${name}</strong><small>${detail}</small></span>${icon('ChevronRight')}</button>`).join('')}</div>`,
    'small',
  );
  $$('[data-choice]', dialog).forEach(
    (b) =>
      (b.onclick = () => {
        dialog.close();
        opts[b.dataset.choice][3]();
      }),
  );
}
function uploader(accept, label, note, process, paste = false) {
  modal(
    label,
    `<label class="upload">${icon('Upload', 29)}<strong>Choose a file or drop it here</strong><small>${note}</small><input type="file" id="uploadFile" accept="${accept}"></label>
 ${paste ? `<div class="field"><label for="paste">Or paste a table</label><textarea rows="5" id="paste" placeholder="E (kV/cm)&#9;P (μC/cm²)"></textarea></div>` : ''}
 <div class="err" role="alert"></div><div class="inline spread"><small class="lock">${icon('LockKeyhole', 15)} Processed locally on this device</small>${paste ? button('readpaste', 'Read table', 'ClipboardPaste', 'primary') : ''}</div>`,
  );
  const handle = async (file) => {
    try {
      if (!file) return;
      if (file.size > 24 * 1024 * 1024) throw Error('Choose a file smaller than 24 MB.');
      await process(file);
    } catch (e) {
      showErr(e);
    }
  };
  const zone = $('.upload'),
    input = $('#uploadFile');
  zone.ondragover = (e) => {
    e.preventDefault();
    zone.classList.add('over');
  };
  zone.ondragleave = () => zone.classList.remove('over');
  zone.ondrop = (e) => {
    e.preventDefault();
    zone.classList.remove('over');
    handle(e.dataTransfer.files[0]);
  };
  input.onchange = () => {
    handle(input.files[0]);
    input.value = '';
  };
  if (paste) $('#readpaste').onclick = () => handle(new File([$('#paste').value], 'Pasted data.txt'));
}
function showErr(e) {
  let el = $('.err', dialog);
  if (el && dialog.open) el.textContent = e.message;
  else toast(e.message || e);
}
function details(r, summary, extra = '') {
  return `<section class="panel details"><div class="spread inline"><h2>${icon('Database', 21)}Measurement details</h2>${ib('expandDetails', 'Toggle measurement details', 'ChevronDown')}</div>
 <div class="meta">${summary.map(([k, v]) => `<span>${k} <strong>${esc(v)}</strong></span>`).join('')}${r.local ? '' : `<button id="record" class="link">View record ${icon('ExternalLink', 14)}</button>`}</div>
 <div id="more" hidden><p>${esc(r.description)}</p>${extra}${r.doi ? `<p>${ext('https://doi.org/' + r.doi, r.doi)} &nbsp; · &nbsp; ${ext(r.licenseUrl || 'https://creativecommons.org/licenses/by/4.0/', r.license)}</p>` : ''}</div></section>`;
}
function wireDetails(r) {
  if ($('#record')) $('#record').onclick = () => recordModal(r);
  $('#expandDetails').onclick = (e) => {
    const expanded = $('#more').hidden;
    $('#more').hidden = !expanded;
    e.currentTarget.setAttribute('aria-expanded', String(expanded));
    e.currentTarget.innerHTML = icon(expanded ? 'ChevronUp' : 'ChevronDown');
  };
}
function route(hash) {
  if (dialog.open) dialog.close();
  if (location.hash === '#' + hash) render();
  else location.hash = hash;
}
async function getData(url, raw = false) {
  const res = await fetch('data/' + url);
  if (!res.ok) throw Error('Could not load ' + url);
  return raw ? res.arrayBuffer() : res.json();
}
