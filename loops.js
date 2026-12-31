'use strict';
let chosen,
  overlays = [],
  zoom = 1,
  markers = true;
const loopOptions = () => [...ownLoops, ...loops];
const punit = 'μC/cm²',
  eunit = 'kV/cm',
  wunit = 'J/cm³';
const metrics = [
  ['prPos', 'Pᵣ⁺', punit, coral],
  ['prNeg', 'Pᵣ⁻', punit, blue],
  ['ecPos', 'E꜀⁺', eunit, blue],
  ['ecNeg', 'E꜀⁻', eunit, coral],
  ['pMax', 'Pₘₐₓ', punit],
  ['imprint', 'Imprint', eunit],
  ['loss', 'Energy loss', wunit],
  ['wrec', 'Recoverable energy', wunit],
  ['eta', 'Efficiency', '%'],
];
const swatch = (c) => `<span class="swatch" style="background:${c}"></span>`;
function loopMenu(active) {
  let names = [...new Set(loopOptions().map((r) => r.material))];
  return names
    .map(
      (n) =>
        `<optgroup label="${esc(showFormula(n))}">${loopOptions()
          .filter((r) => r.material === n)
          .map((r) => option(r.id, labelOf(r), active))
          .join('')}</optgroup>`,
    )
    .join('');
}
function paramRows(a, start, end) {
  return metrics
    .slice(start, end)
    .map(
      ([k, l, u, c]) =>
        `<div class="measure">${c ? `<i style="background:${c}"></i>` : ''}<span class="${c || k === 'pMax' ? 'symbol' : ''}">${l}</span><b>${number(a[k], k === 'loss' || k === 'wrec' ? 3 : 2)}</b><small>${u}</small></div>`,
    )
    .join('');
}
function drawLoop() {
  const obj = $('#plot');
  if (!obj || activeRoute !== 'loops') return;
  let lines = overlays.length
    ? [chosen, ...overlays].map((r, i) => ({ points: r.points, color: palette[i], label: labelOf(r) }))
    : loopLines(chosen);
  chart(obj, lines, {
    markers: markers ? chosen.stats : null,
    zoom,
    title: `${labelOf(chosen)} · P–E loop`,
  });
}
let drawRequest = 0;
async function renderLoop(id) {
  const version = ++drawRequest;
  chosen = loopOptions().find((r) => r.id === id) || chosen || loops[0];
  overlays = overlays.filter((r) => r !== chosen);
  if ([chosen, ...overlays].some((r) => !r.points)) {
    view.innerHTML = '<section class="panel errorpage" role="status">Loading measurement…</section>';
    try {
      await Promise.all([chosen, ...overlays].map(hydrate));
    } catch (e) {
      if (version !== drawRequest || activeRoute !== 'loops') return;
      view.innerHTML =
        '<section class="panel errorpage">' +
        esc(e.message) +
        ' ' +
        button('retryCurve', 'Retry', 'RotateCcw') +
        '</section>';
      $('#retryCurve').onclick = () => renderLoop(id);
      return;
    }
    if (version !== drawRequest || activeRoute !== 'loops') return;
  }
  const r = chosen,
    a = r.stats,
    compare = overlays.length,
    all = [r, ...overlays];
  const legend = compare
    ? all
        .map(
          (l, i) =>
            `<span>${swatch(palette[i])}${esc(labelOf(l))}${i ? ib('remove' + i, 'Remove comparison', 'X') : ''}</span>`,
        )
        .join('')
    : `<span>${swatch(blue)}Ascending</span><span>${swatch(coral)}Descending</span>`;
  view.innerHTML = `<div class="grid loopgrid"><section class="panel graph">
 <div class="toolbar"><div class="selector">${swatch(blue)}${drop('series', 'Measurement', loopMenu(r.id))}</div>
 ${button('compare', compare ? 'Compare (' + compare + ')' : 'Compare', 'Plus', 'sm')}
 <div class="tools">${zoom > 1 ? ib('reset', 'Reset zoom', 'RotateCcw') : ''}${ib('zoom', zoom > 1 ? 'Zoom out' : 'Zoom in', zoom > 1 ? 'ZoomOut' : 'ZoomIn')}${ib('expand', 'Expand plot', 'Maximize2')}</div>${fileActions()}</div>
 <div id="plot" class="plot"></div><div class="plotbottom"><div class="legend">${legend}</div><label class="toggle">${compare ? 'Primary markers' : 'Show markers'}<input id="markers" type="checkbox" ${markers ? 'checked' : ''}><i></i></label></div>
 </section><section class="panel params">
 <h2>Loop parameters${ib('info', 'Calculation methods', 'Info')}</h2>
 ${a.eta == null && r.quality !== 'Unipolar' ? `<h3>Remanent polarization</h3>${paramRows(a, 0, 2)}<h3>Coercive field</h3>${paramRows(a, 2, 4)}` : `<h3>Unipolar storage</h3>${paramRows(a, 7, 9)}`}
 <h3>Other parameters</h3>${paramRows(a, 4, 7)}</section></div>
 ${
   compare
     ? `<section class="panel comparisons"><div class="spread inline"><h2>Comparison</h2><button class="link" id="clear">Clear all</button></div><div class="scroll"><table><thead><tr><th>Measurement</th>${metrics
         .slice(0, 7)
         .map(([, label, unit]) => `<th>${label} <small>${unit}</small></th>`)
         .join('')}</tr></thead><tbody>${all
         .map(
           (l, i) =>
             `<tr><td>${swatch(palette[i])}${esc(labelOf(l))}</td>${metrics
               .slice(0, 7)
               .map(([k]) => `<td>${number(l.stats[k], k === 'loss' ? 3 : 2)}</td>`)
               .join('')}</tr>`,
         )
         .join(
           '',
         )}</tbody></table></div>${overlays.map((l) => (l.stats.warnings.length ? notice([labelOf(l) + ' · ' + l.stats.warnings.join(' ')]) : '')).join('')}</section>`
     : ''
 }
 ${details(
   r,
   [
     ['Material', showFormula(r.material)],
     ['Source', r.source],
     ['Points', r.points.length.toLocaleString('en-US')],
   ],
   rows([
     ['Conditions', esc(r.conditions)],
     ['Data type', esc(r.provenance)],
     ['Composition', esc(r.formula)],
     ['Reference', esc(r.citation)],
   ]),
 )}
 ${notice([...a.warnings, ...(r.importWarnings || [])])}`;
  wireDetails(r);
  $('#info').onclick = guide;
  $('#markers').onchange = (e) => {
    markers = e.target.checked;
    drawLoop();
  };
  $('#series').onchange = (e) => {
    zoom = 1;
    route('loops/' + e.target.value);
  };
  $('#compare').onclick = compareDialog;
  if (compare) {
    $('#clear').onclick = () => {
      overlays = [];
      renderLoop();
    };
    overlays.forEach(
      (l, i) =>
        ($('#remove' + (i + 1)).onclick = () => {
          overlays.splice(i, 1);
          renderLoop();
        }),
    );
  }
  $('#zoom').onclick = () => {
    zoom = zoom === 1 ? 1.75 : 1;
    $('#zoom').innerHTML = icon(zoom === 1 ? 'ZoomIn' : 'ZoomOut');
    $('#zoom').title = zoom === 1 ? 'Zoom in' : 'Zoom out';
    $('#zoom').setAttribute('aria-label', $('#zoom').title);
    drawLoop();
  };
  if ($('#reset'))
    $('#reset').onclick = () => {
      zoom = 1;
      renderLoop();
    };
  $('#expand').onclick = () => {
    const expanded = $('.graph').classList.toggle('expanded');
    $('#expand').innerHTML = icon(expanded ? 'Minimize2' : 'Maximize2');
    $('#expand').title = expanded ? 'Exit expanded view' : 'Expand plot';
    $('#expand').setAttribute('aria-label', $('#expand').title);
  };
  $('#export').onclick = () => {
    const names = compare
      ? all.map((l, i) => [labelOf(l), palette[i]])
      : [
          [labelOf(r), '#101728'],
          ['Ascending', blue],
          ['Descending', coral],
        ];
    menu('Export measurement', [
      ['Curve data', 'Ordered E and P values with record IDs · CSV', 'FileSpreadsheet', () => saveLoops(all)],
      [
        'Loop parameters',
        'All measurements in the current plot · CSV',
        'Table2',
        () =>
          csv('loop-parameters', [
            ['ID', 'Measurement', ...metrics.map(([, l, u]) => l + ' (' + u + ')'), 'Warnings', 'DOI'],
            ...all.map((l) => [
              l.id,
              labelOf(l),
              ...metrics.map(([k]) => l.stats[k]),
              l.stats.warnings.join(' '),
              l.doi,
            ]),
          ]),
      ],
      [
        'Vector figure',
        'Current axes, traces and markers · SVG',
        'ChartSpline',
        () => savePlot(r.id + '.svg', names),
      ],
      [
        'High-resolution figure',
        'Three times the displayed size · PNG',
        'FileImage',
        () => savePlot(r.id, names),
      ],
    ]);
  };
  $('#import').onclick = () => importLoop(false);
  observePlot($('#plot'), drawLoop);
}
function saveLoops(rr) {
  csv(rr.length > 1 ? 'loop-comparison' : rr[0].id, [
    [
      'Record ID',
      'Electric field (kV/cm)',
      'Polarization (μC/cm²)',
      'DOI',
      'Source',
      'Citation',
      'License',
      'License URL',
      'Processing',
    ],
    ...rr.flatMap((r) =>
      r.points.map(([x, y]) => [
        r.id,
        x,
        y,
        r.doi,
        r.source,
        r.citation,
        r.license,
        r.licenseUrl,
        r.description,
      ]),
    ),
  ]);
}
function compareDialog() {
  modal(
    'Compare loops',
    `<p>Overlay up to three more measurements. Axes use common units. Check the field range and measurement conditions before comparing.</p>
 <div class="spread inline">${button('morefile', 'Import data', 'Upload', 'sm')}<span id="selcount"></span></div><input id="filterCompare" class="compare-search" type="search" placeholder="Find a material or condition" aria-label="Filter comparison list"><div class="picklist">${loopOptions()
   .filter((l) => l !== chosen)
   .map(
     (l) =>
       `<label><input type="checkbox" value="${l.id}" ${overlays.includes(l) ? 'checked' : ''}><div><b>${esc(labelOf(l))}</b><small>${esc(l.conditions)}</small></div></label>`,
   )
   .join('')}</div>
 <div class="actions end">${button('update', 'Apply comparison', 'Check', 'primary')}</div>`,
  );
  const boxes = $$('.picklist input', dialog),
    picked = () => boxes.filter((el) => el.checked);
  const optionsById = new Map(loopOptions().map((r) => [r.id, r]));
  const compareSearch = boxes.map((box) => {
    const r = optionsById.get(box.value);
    return [
      box.closest('label'),
      searchKey([labelOf(r), r.formula, r.conditions, r.method, r.source, r.doi, r.id].join(' ')),
    ];
  });
  $('#filterCompare').oninput = (e) => {
    const matches = searchTerms(e.target.value);
    for (const [row, key] of compareSearch) row.hidden = !matches(key);
  };
  const sync = () => {
    const n = picked().length;
    $('#selcount').textContent = n + ' / 3 selected';
    boxes.forEach((el) => (el.disabled = !el.checked && n >= 3));
    $('#morefile').disabled = n >= 3;
  };
  boxes.forEach((el) => (el.onchange = sync));
  sync();
  const selected = () => picked().map((el) => loopOptions().find((l) => l.id === el.value));
  $('#morefile').onclick = () => importLoop(true, selected());
  $('#update').onclick = () => {
    overlays = selected();
    dialog.close();
    zoom = 1;
    renderLoop();
  };
}
async function importLoop(compare, list = []) {
  uploader(
    '.xlsx,.csv,.tsv,.txt,.dat',
    compare ? 'Import comparison' : 'Import P–E data',
    'CSV, TSV, TXT, DAT (24 MB) or XLSX (12 MB)',
    async (file) => {
      let sheets;
      if (/\.xlsx$/i.test(file.name)) sheets = await AtlasExcel.read(await file.arrayBuffer());
      else sheets = [{ name: 'Table', text: await file.text() }];
      if (!sheets.length) throw Error('No readable worksheets found.');
      let idx = sheets.findIndex((s) => {
        try {
          return AtlasCore.parseTable(s.text).rows.length >= 2;
        } catch {
          return false;
        }
      });
      if (idx < 0) throw Error('No numeric pairs found. Use two or more columns with consistent delimiters.');
      mapping(file.name, sheets, idx, compare, list);
    },
    true,
  );
}
function mapping(name, sheets, idx, compare, list) {
  let parsed;
  try {
    parsed = AtlasCore.parseTable(sheets[idx].text);
  } catch (e) {
    return showErr(e);
  }
  const { headers, rows: table, xIndex, yIndex } = parsed;
  const columns = (i) => headers.map((h, j) => option(j, `${j + 1} · ${h}`, i)).join('');
  const xu = ['kV/cm', 'MV/cm', 'V/cm', 'V/m', 'kV/m', 'MV/m', 'V/nm', 'V'],
    yu = ['μC/cm²', 'C/m²', 'mC/m²', 'nC/cm²', 'C/cm²', 'μC', 'nC', 'C'];
  function guess(h, units) {
    if (/^Column \d+$/.test(h)) return units[0];
    let clean = (t) =>
      t
        .replace(/\s/g, '')
        .replace(/[μµ]/g, 'u')
        .replace(/\^?2|²/g, '2');
    let result = units
      .filter((u) =>
        u.length === 1
          ? new RegExp('(^|[^A-Za-z])' + u + '($|[^A-Za-z])').test(h)
          : clean(h).includes(clean(u)),
      )
      .sort((a, b) => b.length - a.length)[0];
    return result || units[0];
  }
  const opts = (u, i) => u.map((s) => option(s, s, guess(headers[i], u))).join('');
  modal(
    'Map measurement columns',
    `<p class="truncate">${esc(name)} · ${table.length.toLocaleString()} numeric rows</p>
 ${sheets.length > 1 ? `<label class="field">Worksheet ${drop('sheet', 'Worksheet', sheets.map((s, i) => option(i, s.name, idx)).join(''))}</label>` : ''}
 <div class="formgrid">
 <label>Field or voltage${drop('mx', 'Field column', columns(xIndex))}</label><label>Unit${drop('ux', 'Field unit', opts(xu, xIndex))}</label>
 <label>Polarization or charge${drop('my', 'Polarization column', columns(yIndex))}</label><label>Unit${drop('uy', 'Polarization unit', opts(yu, yIndex))}</label>
 <label id="thickness" hidden>Film thickness (nm)<input type="number" id="nm" min="0" step="any"></label>
 <label id="electrode" hidden>Electrode area (mm²)<input type="number" id="area" min="0" step="any"></label>
 <label>First row<input id="first" type="number" min="1" max="${table.length}" value="1"></label><label>Last row<input id="last" type="number" min="1" max="${table.length}" value="${table.length}"></label></div>
 <div id="peek"></div><small>Check the units and select a single cycle in acquisition order. Only numeric pairs will be analyzed.</small>
 <div class="err" role="alert"></div><div class="actions end">${button('another', 'Back', '', 'sm')}${button('apply', 'Analyze loop', 'Activity', 'primary')}</div>`,
  );
  const update = () => {
    $('#thickness').hidden = $('#ux').value !== 'V';
    $('#electrode').hidden = yu.indexOf($('#uy').value) < 5;
    let i = Math.max(0, +$('#first').value - 1);
    $('#peek').innerHTML =
      `<table><thead><tr><th>Row</th><th>Field / Voltage</th><th>Polarization / Charge</th></tr></thead><tbody>${table
        .slice(i, Math.min(i + 3, +$('#last').value))
        .map(
          (row, j) =>
            `<tr><td>${i + j + 1}</td><td>${row[$('#mx').value]}</td><td>${row[$('#my').value]}</td></tr>`,
        )
        .join('')}</tbody></table>`;
  };
  $('#mx').onchange = (e) => {
    $('#ux').value = guess(headers[e.target.value], xu);
    update();
  };
  $('#my').onchange = (e) => {
    $('#uy').value = guess(headers[e.target.value], yu);
    update();
  };
  if ($('#sheet')) $('#sheet').onchange = (e) => mapping(name, sheets, +e.target.value, compare, list);
  $$('.formgrid input,.formgrid select', dialog).forEach((el) => (el.oninput = update));
  update();
  $('#another').onclick = () => importLoop(compare, list);
  $('#apply').onclick = () => {
    try {
      const ix = +$('#mx').value,
        iy = +$('#my').value,
        fx = xu.indexOf($('#ux').value),
        fy = yu.indexOf($('#uy').value),
        start = +$('#first').value,
        end = +$('#last').value,
        nm = +$('#nm').value,
        area = +$('#area').value;
      if (ix === iy) throw Error('Select two different columns.');
      if (fx === 7 && !(nm > 0)) throw Error('Enter the film thickness for voltage conversion.');
      if (fy >= 5 && !(area > 0)) throw Error('Enter the electrode area for charge conversion.');
      if (
        ![start, end].every(Number.isInteger) ||
        start < 1 ||
        end > table.length ||
        start >= end ||
        end - start > 199999
      )
        throw Error('Select between 2 and 200,000 rows within the table.');
      const sx = [1, 1000, 0.001, 0.00001, 0.01, 10, 10000, 10000 / nm][fx],
        sy = [1, 100, 0.1, 0.001, 1e6, 100 / area, 0.1 / area, 1e8 / area][fy];
      const points = table
        .slice(start - 1, end)
        .map((row) => [row[ix] * sx, row[iy] * sy])
        .filter((row) => row.every(Number.isFinite));
      const stats = AtlasCore.analyze(points),
        skipped = end - start + 1 - points.length;
      let r = {
        local: true,
        id: uid(),
        title:
          name.replace(/\.(xlsx|dat|txt|csv|tsv)$/i, '') +
          (sheets.length > 1 ? ' · ' + sheets[idx].name : ''),
        material: 'Local file',
        conditions: `Rows ${start}–${end} · ${xu[fx]} & ${yu[fy]}`,
        source: 'Local import',
        points,
        stats,
        description: `${name} · ${headers[ix]} × ${sx} → kV/cm, ${headers[iy]} × ${sy} → μC/cm².`,
        importWarnings: skipped ? [`Skipped ${skipped} incomplete rows.`] : [],
      };
      ownLoops.unshift(r);
      zoom = 1;
      dialog.close();
      if (compare) {
        overlays = [...list, r];
        renderLoop();
      } else {
        overlays = [];
        chosen = r;
        route('loops');
      }
    } catch (e) {
      showErr(e);
    }
  };
}
