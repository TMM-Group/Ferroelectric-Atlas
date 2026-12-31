'use strict';

// Only the published collection contributes to counts. Imports stay local to the tools.
const renderOverview = (() => {
  const fmt = (n) => n.toLocaleString('en-US');
  const loopId = 'sd-23473-103721';
  const imageIds = ['mixed-phase', 'mixed-amplitude', 'mixed-topography'];
  const series = [
    ['Activity', 'Electrical sweeps', '电学曲线', ['loops', 'pv', 'ie']],
    ['Microscope', 'Microscopy', '扫描探针显微数据', ['maps', 'spec', 'grid']],
    ['ChartSpline', 'Other measurements', '其他测量', ['pr', 'pund', 'relative']],
  ];
  const chineseNames = {
    loops: 'P–E 电滞回线',
    pv: 'P–V 电压回线',
    ie: 'I–E 电流曲线',
    maps: 'PFM / AFM 图像',
    spec: '局域 PFM 谱',
    grid: '网格谱数据',
    pr: '剩余极化曲线',
    pund: 'PUND 脉冲曲线',
    relative: '归一化 P–E 曲线',
  };
  function inventory() {
    const counts = {},
      channels = {};
    for (const r of allRecords) {
      counts[r.kind] = (counts[r.kind] || 0) + 1;
      if (r.kind === 'maps') channels[r.channel] = (channels[r.channel] || 0) + 1;
    }
    return {
      counts,
      channels,
      total: allRecords.length,
      archive: collection.archive.length,
      mainSources: studies.filter((s) => s.records).length,
      archiveSources: studies.filter((s) => s.archive).length,
      external: studies.filter((s) => !s.archive && !s.records).length,
    };
  }
  function summary(t, data) {
    const groups = series
      .map(
        ([ic, en, zh, keys]) =>
          `<section class="inv-group"><h2>${icon(ic, 18)}${t(en, zh)}</h2>
        ${keys.map((k) => `<a href="#database/kind/${k}" data-kind="${k}"><span>${t(kindName[k], chineseNames[k])}</span><b>${fmt(data.counts[k] || 0)}</b>${icon('ChevronRight', 14)}</a>`).join('')}
      </section>`,
      )
      .join('');
    return `<section class="panel inventory" aria-labelledby="overview-title">
      <div class="inv-content">
        <div class="inv-head"><h1 id="overview-title">${t('Experimental records', '实验记录总数')}</h1>
          <strong>${fmt(data.total)}</strong>
          <a href="#database/kind/all">${t('Browse database', '浏览数据库')} ${icon('ChevronRight', 16)}</a></div>
        ${groups}
      </div>
      <div class="inv-foot">
        <button class="link" id="countGuide">${icon('Info', 16)}${t('How records are counted', '统计口径与数据说明')}</button>
        <div><a href="#database/kind/archive">${t(`${fmt(data.archive)} digitized curves in a separate archive`, `独立档案 · ${fmt(data.archive)} 条数字化曲线`)}</a>
          <a href="#database/kind/studies">${t(`${studies.length} source DOIs`, `${studies.length} 个来源 DOI`)} ${icon('ChevronRight', 15)}</a>
        </div>
      </div>
    </section>`;
  }
  function countGuide(t, d) {
    const c = d.channels,
      grid = beps;
    const entries = [
      [
        'loops',
        'Polarization versus electric field. Includes bipolar, minor and unipolar sweeps.',
        '极化强度随电场的变化，包括双极、局部和单极扫描。',
      ],
      [
        'pv',
        'Polarization versus applied voltage. Converting voltage to field requires sample geometry.',
        '极化随外加电压的变化。换算电场需要样品厚度等几何信息。',
      ],
      [
        'ie',
        'Current versus field. A current peak may accompany switching, but leakage can also contribute.',
        '电流随电场的变化。极化翻转可能产生电流峰，也要考虑漏电。',
      ],
      [
        'maps',
        `Each image channel counts once. The collection contains ${c.phase} phase, ${c.amplitude} amplitude, ${c.topography} height and ${c.contrast} normalized contrast maps.`,
        `每个图像通道单独计数。包括 ${c.phase} 幅相位图、${c.amplitude} 幅振幅图、${c.topography} 幅形貌图和 ${c.contrast} 幅归一化对比度图。`,
      ],
      [
        'spec',
        'A pair of amplitude and phase traces recorded at a local probe position. One location can have several measurement conditions.',
        '探针在一个位置测得的一组振幅谱和相位谱。同一位置可在多种条件下测量。',
      ],
      [
        'grid',
        `One ${grid.width} × ${grid.height} scan contains ${fmt(grid.width * grid.height)} locations with ${grid.frames} bias steps each. The grid counts once. ${grid.missing} readings are missing.`,
        `一套 ${grid.width} × ${grid.height} 网格含 ${fmt(grid.width * grid.height)} 个测点，每点 ${grid.frames} 个偏压步，共缺失 ${grid.missing} 个读数。整套网格计为一条记录。`,
      ],
      [
        'pr',
        'Remanent response after field pulses. These scans retain the original numerical scale.',
        '撤去脉冲电场后的剩余响应。这些曲线保留源文件的数值尺度。',
      ],
      [
        'pund',
        'Positive-up negative-down pulses compare switching and non-switching responses. This category counts the separately listed PUND traces.',
        'PUND 通过正、负方向的成对脉冲区分翻转与非翻转响应。此栏只统计单列的 PUND 曲线。',
      ],
      [
        'relative',
        'Polarization divided by a reference value. The vertical axis has no absolute polarization unit.',
        '极化值除以参考值后得到相对量，纵轴不表示绝对极化强度。',
      ],
    ];
    modal(
      t('How records are counted', '统计口径与数据说明'),
      `<div class="guide overview-guide" lang="${t('en', 'zh-CN')}">
      <p>${t(`${fmt(d.total)} records come from ${d.mainSources} source DOIs. A specimen can contribute multiple scans, channels or temperatures. Local imports are excluded.`, `主库的 ${fmt(d.total)} 条记录来自 ${d.mainSources} 个来源 DOI。同一样品可在不同温度或不同通道下多次测量。统计不含本地导入数据。`)}</p>
      <p>${t(`The separate archive holds ${d.archive} digitized curves from ${d.archiveSources} papers. Their polarization units need verification. Another ${d.external} references link to external sources only.`, `档案另存 ${d.archiveSources} 篇文献的 ${d.archive} 条数字化曲线，极化单位待核实。此外，${d.external} 个来源仅提供外链。`)}</p>
      ${entries.map(([key, en, zh]) => `<p><a href="#database/kind/${key}"><strong>${t(kindName[key], chineseNames[key])} (${d.counts[key]})</strong></a> · ${t(en, zh)}</p>`).join('')}
      <a href="#sources">${t('Sources, credits and licenses', '来源、引用与许可')}</a></div>`,
    );
  }

  function switches(id, name, choices, selected) {
    return `<div class="lesson-switch" role="group" id="${id}" aria-label="${name}">${choices.map(([key, label]) => `<button type="button" data-topic="${key}" aria-pressed="${key === selected}">${label}</button>`).join('')}</div>`;
  }
  function wireSwitch(id, show) {
    const buttons = $$('#' + id + ' button');
    for (const btn of buttons)
      btn.onclick = () => {
        buttons.forEach((b) => b.setAttribute('aria-pressed', b === btn));
        show(btn.dataset.topic);
      };
  }
  function loopPanel(t, r) {
    return `<article class="panel lesson loop-lesson">
      <div class="lesson-head"><h2>${icon('Activity', 22)}${t('P–E hysteresis loop', 'P–E 电滞回线')}</h2>
        <a id="tryLoop" href="#loops/${r.id}">${t('Open analyzer', '打开分析器')} ${icon('ChevronRight', 16)}</a></div>
      <p class="lesson-intro">${t('Sweep the electric field E back and forth. The sample’s average polarization P follows different paths as the field rises and falls.', '横轴是电场 E，纵轴是样品的平均极化强度 P。电场增大和减小时，极化沿着不同的路径变化，于是形成回线。')}</p>
      ${switches(
        'loopTopics',
        t('Loop feature', '回线特征'),
        [
          ['pr', t('Remanence', '剩余极化')],
          ['ec', t('Coercive field', '矫顽场')],
          ['loss', t('Energy loss', '能量损耗')],
        ],
        'pr',
      )}
      <div class="lesson-figure">
        <div id="primerPlot"></div>
        <div class="sweep-key"><span>${swatch(blue)}${t('Increasing field', '电场增大')}</span>
        <span>${swatch(coral)}${t('Decreasing field', '电场减小')}</span></div>
      </div>
      <div class="lesson-note" aria-live="polite" id="loopNote"></div>
      <div class="lesson-credit"><span>${t('Doped PZT ceramic · 22 °C · 1 Hz', '掺杂 PZT 陶瓷 · 22 °C · 1 Hz')}</span>
        <a href="#database/${r.id}">${t('Digitized trace', '数字化回线')} ${icon('ChevronRight', 14)}</a></div>
    </article>`;
  }
  function teachLoop(t, r) {
    const chart = $('#primerPlot'),
      stats = r.stats;
    let topic = 'pr';
    // The example is from a published PZT trace. Render both branches in
    // acquisition order. Use the analyzer's actual zero crossings and integral.
    function draw() {
      if (!chart.isConnected) return;
      const w = chart.clientWidth,
        h = chart.clientHeight;
      if (w < 100 || h < 100) return;
      const small = w < 430,
        left = small ? 42 : 55,
        right = w - 12,
        top = 9,
        bottom = h - 42;
      const X = (x) => left + ((x + 26) / 52) * (right - left);
      const Y = (y) => bottom - ((y + 64) / 128) * (bottom - top);
      const line = (x, y, a, b, cls) => `<path d="M${x},${y}L${a},${b}" class="${cls}"/>`;
      const text = (x, y, v, anchor = 'middle', cls = 'tick') =>
        `<text x="${x}" y="${y}" text-anchor="${anchor}" class="${cls}">${v}</text>`;
      const axisX = t('Electric field E (kV/cm)', '电场 E (kV/cm)'),
        axisY = t('Polarization P (μC/cm²)', '极化强度 P (μC/cm²)');
      let svg = '';
      for (const v of [-20, -10, 0, 10, 20]) {
        svg += line(X(v), top, X(v), bottom, v ? 'gridline' : 'axis') + text(X(v), bottom + 16, number(v, 0));
      }
      for (const v of [-40, -20, 0, 20, 40]) {
        svg +=
          line(left, Y(v), right, Y(v), v ? 'gridline' : 'axis') +
          text(left - 7, Y(v) + 4, number(v, 0), 'end');
      }
      svg +=
        text(X(0), h - 4, axisX, 'middle', 'axis-title') +
        `<g transform="translate(13 ${Y(0)}) rotate(-90)">${text(0, 0, axisY, 'middle', 'axis-title')}</g>`;
      if (topic === 'loss') svg += `<path fill="#dfe8ff" opacity=".8" d="${svgPath(r.points, X, Y)}Z"/>`;
      for (const branch of loopLines(r)) {
        svg += `<path class="trace" d="${svgPath(branch.points, X, Y)}" stroke="${branch.color}"/>`;
      }
      // Value labels point to the interpolated crossing, not the nearest sample.
      const label = (x, y, name, value, dx, dy) => {
        const a = X(x),
          b = Y(y),
          u = a + dx,
          v = b + dy;
        return (
          line(a, b, u, v, 'leader') +
          `<circle cx="${a}" cy="${b}" r="5" fill="white" stroke="#132041" stroke-width="2.5"/>` +
          text(
            u + (dx > 0 ? 5 : -5),
            v + 4,
            name + ' = ' + number(value, 1),
            dx > 0 ? 'start' : 'end',
            'callout',
          )
        );
      };
      const dx = small ? 11 : 23;
      let alt = '';
      if (topic === 'pr') {
        svg += label(0, stats.prPos, 'Pᵣ⁺', stats.prPos, -dx, -18);
        svg += label(0, stats.prNeg, 'Pᵣ⁻', stats.prNeg, dx, 18);
        alt = 'Pᵣ⁺ ' + number(stats.prPos, 1) + ', Pᵣ⁻ ' + number(stats.prNeg, 1) + ' μC/cm²';
      } else if (topic === 'ec') {
        svg += label(stats.ecNeg, 0, 'E꜀⁻', stats.ecNeg, dx, 29);
        svg += label(stats.ecPos, 0, 'E꜀⁺', stats.ecPos, -dx, -29);
        alt = 'E꜀⁻ ' + number(stats.ecNeg, 1) + ', E꜀⁺ ' + number(stats.ecPos, 1) + ' kV/cm';
      } else {
        alt = number(stats.loss, 2) + ' J/cm³';
        svg += text(X(0), Y(0) + 5, alt, 'middle', 'callout');
      }
      chart.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc([axisY, axisX, alt].join(' · '))}">${svg}</svg>`;
    }
    function show(key) {
      topic = key;
      const copy = {
        pr: [
          t('What remains when the field is off?', '电场撤去后，还剩多少极化？'),
          t(
            'Read the two dots on the vertical axis at E&nbsp;=&nbsp;0. These values of remanent polarization (Pᵣ) show the two states the material can remember.',
            '在 E = 0 的纵轴上读出两个交点，就是剩余极化 Pᵣ。正负两种极化状态让材料可以“记住”之前的电场方向。',
          ),
        ],
        ec: [
          t('How strong a field reverses the net polarization?', '多大的反向电场能让净极化变号？'),
          t(
            'Find where each branch crosses P&nbsp;=&nbsp;0. The horizontal coordinates are the coercive fields (E꜀). Individual regions can switch at different fields.',
            '找到两条曲线与 P = 0 横轴的交点，其横坐标就是正、负矫顽场 E꜀。不同区域的极化翻转可以发生在不同电场下。',
          ),
        ],
        loss: [
          t('What does the area inside the loop mean?', '回线围成的面积代表什么？'),
          t(
            'The shaded area estimates energy lost per unit volume in one cycle. A small gap between the digitized endpoints was closed for this estimate.',
            '阴影面积估算材料每个周期在单位体积内损耗的能量。计算时用直线连接了数字化曲线首尾间的微小间隙。',
          ),
        ],
      }[key];
      $('#loopNote').innerHTML = `<h3>${copy[0]}</h3><p>${copy[1]}</p>`;
      draw();
    }
    $('#tryLoop').onclick = () => {
      overlays = [];
      zoom = 1;
      markers = true;
    };
    wireSwitch('loopTopics', show);
    show('pr');
    observePlot(chart, draw);
  }

  function pfmPanel(t, r) {
    return `<article class="panel lesson pfm-lesson">
      <div class="lesson-head"><h2>${icon('Microscope', 22)}${t('PFM images', 'PFM 图像')}</h2>
      <a id="tryPFM" href="#pfm/${r.id}">${t('Open PFM Studio', '打开 PFM Studio')} ${icon('ChevronRight', 16)}</a></div>
      <p class="lesson-intro">${t('In piezoresponse force microscopy (PFM), a probe senses tiny local vibrations driven by an alternating voltage.', '压电响应力显微镜（PFM）用探针逐点测量材料表面在交流电压下的微小振动。切换通道，对比同一区域的不同信号。')}</p>
      ${switches(
        'pfmTopics',
        t('Microscopy channel or overlay', '显微通道与标注'),
        [
          ['phase', t('Phase', '相位')],
          ['amp', t('Amplitude', '振幅')],
          ['height', t('Height', '形貌')],
          ['edges', t('Domain walls', '畴壁')],
        ],
        'phase',
      )}
      <div class="lesson-figure map-figure">
        <div class="primer-scan">
          <canvas id="primerMap" width="${r.width}" height="${r.height}" tabindex="0" aria-describedby="pixelGuide"></canvas>
          <span id="pointA" class="map-point" hidden>A</span><span id="pointB" class="map-point" hidden>B</span>
          <span class="primer-bar">${r.widthNm / 4} nm</span>
        </div>
        <div class="scan-panel">
          <div id="scanKey"></div>
          <div id="pointReadings" aria-live="polite"></div>
          <div id="pixelGuide">${t('Click the map or use arrow keys to move B.', '点击图像或用方向键移动 B 点。')}</div>
          <button id="resetPoint" class="link">${icon('RotateCcw', 14)} ${t('Reset points', '重置测点')}</button>
        </div>
      </div>
      <div class="lesson-note" aria-live="polite" id="pfmNote"></div>
      <div class="lesson-credit"><span>${t('PZT film · 2 μm scan · 8-bit map', 'PZT 薄膜 · 扫描宽度 2 μm · 8 位图像')}</span>
        <a id="mapCredit" href="#database/${r.id}">${t('Image record', '图像记录')} ${icon('ChevronRight', 14)}</a></div>
    </article>`;
  }
  function teachPFM(t, maps) {
    const canvas = $('#primerMap'),
      panel = $('#pointReadings'),
      reset = $('#resetPoint');
    const a = [145, 400],
      start = [247, 100],
      { width, height } = maps[0];
    const bd = $('#pointB'),
      ad = $('#pointA');
    const colors = Array.from({ length: 6 }, (_, i) => `rgb(${lut[i * 51]})`).join(',');
    const channels = {
      phase: [
        0,
        t('Phase', '相位'),
        t('What do the two colors mean?', '两种颜色代表什么？'),
        t(
          'Phase compares the timing of vibration with the applied voltage. A gap near 180° suggests opposite polarization directions. Colors alone cannot tell us which direction is up.',
          '相位表示表面振动相对外加电压的超前或滞后。两点相差约 180°，可能对应相反的极化方向。仅凭颜色无法确定哪一侧极化向上。',
        ),
      ],
      amp: [
        1,
        t('Amplitude', '振幅'),
        t('Does brighter mean more polarization?', '越亮，极化就越强吗？'),
        t(
          'Brighter areas vibrate more strongly here. The scale is in arbitrary units (a.u.). A weak response makes phase less reliable. Amplitude alone cannot measure polarization.',
          '在这张图中，越亮表示振动越强，单位为任意单位（a.u.）。振幅很低时，相位读数不够可靠。不能只凭振幅确定极化强度。',
        ),
      ],
      height: [
        2,
        t('Height', '形貌'),
        t('Could the pattern come from surface relief?', '图案会不会来自表面起伏？'),
        t(
          'The atomic force microscope (AFM) records surface height in nanometers. Compare ridges and steps with the phase map. Surface features can also change the measured response.',
          '原子力显微镜（AFM）记录表面高度，单位为纳米。把台阶、凸起与相位图对照，判断表面起伏是否也影响了测得的响应。',
        ),
      ],
      edges: [
        0,
        t('Phase', '相位'),
        t('Where might two domains meet?', '两个铁电畴在哪里相接？'),
        t(
          'A domain has a common polarization direction. Cyan marks possible walls between domains. Weak signals can leave gaps. PFM contrast alone cannot prove ferroelectricity.',
          '极化方向一致的区域称为铁电畴，畴之间的界面称为畴壁。青色标出候选畴壁，信号较弱处可能出现断点。仅凭 PFM 对比度无法证实铁电性。',
        ),
      ],
    };
    const cache = [];
    function load(i) {
      return (cache[i] ??= readMap(maps[i]).catch((e) => {
        cache[i] = null;
        throw e;
      }));
    }
    let seq = 0,
      edges,
      b = start,
      display;
    function place(el, [x, y]) {
      el.style.left = ((x + 0.5) * 100) / width + '%';
      el.style.top = ((y + 0.5) * 100) / height + '%';
      el.classList.toggle('flip-x', x > 0.85 * width);
      el.classList.toggle('flip-y', y < 0.15 * height);
      el.hidden = false;
    }
    function update() {
      if (!display) return;
      const { r, arr } = display;
      const val = ([x, y]) => fractionScale(r, arr[y * width + x]);
      const unit = (r.unit === '°' ? '' : ' ') + r.unit;
      const gap = Math.abs(val(a) - val(b));
      const diff = r.unit === '°' ? Math.min(gap, 360 - gap) : gap;
      const row = (name, p) =>
        `<div><span><i style="background:rgb(${lut[arr[p[1] * width + p[0]]]})"></i>${name}</span><b>${number(val(p), 1)}${unit}</b></div>`;
      panel.innerHTML =
        row('A', a) +
        row('B', b) +
        `<div class="point-gap"><span>${r.unit === '°' ? t('Phase gap', '相位差') : t('Difference', '差值')}</span><b>${number(diff, 1)}${unit}</b></div>`;
      place(ad, a);
      place(bd, b);
      ad.hidden = Math.abs(a[0] - b[0]) < 28 && Math.abs(a[1] - b[1]) < 28;
      reset.disabled = b === start;
    }
    function move(x, y) {
      b = [Math.min(width - 1, Math.max(0, x)), Math.min(height - 1, Math.max(0, y))];
      update();
    }
    canvas.onclick = (e) => {
      const rect = canvas.getBoundingClientRect();
      move(
        Math.floor(((e.clientX - rect.left) * width) / rect.width),
        Math.floor(((e.clientY - rect.top) * height) / rect.height),
      );
    };
    canvas.onkeydown = (e) => {
      const step = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
      if (!step) return;
      e.preventDefault();
      move(b[0] + step[0], b[1] + step[1]);
    };
    reset.onclick = () => {
      b = start;
      update();
    };
    async function show(key) {
      const request = ++seq,
        [i, label, question, answer] = channels[key],
        r = maps[i],
        walls = key === 'edges';
      $('#pfmNote').innerHTML = `<h3>${question}</h3><p>${answer}</p>`;
      $('#tryPFM').href = '#pfm/' + r.id;
      $('#mapCredit').href = '#database/' + r.id;
      canvas.setAttribute(
        'aria-label',
        t('PZT film · ', 'PZT 薄膜 · ') + (walls ? t('Phase with candidate walls', '相位与候选畴壁') : label),
      );
      display = null;
      ad.hidden = bd.hidden = true;
      canvas.getContext('2d').clearRect(0, 0, width, height);
      $('#scanKey').innerHTML = '';
      panel.textContent = t('Loading map…', '加载图像中…');
      try {
        const arr = await load(i),
          amp = walls && !edges ? await load(1) : null;
        if (!canvas.isConnected || request !== seq) return;
        if (amp) {
          const scale = (data, index) => Float32Array.from(data, (v) => fractionScale(maps[index], v));
          edges = PfmAnalysis.run(arr, width, height, {
            method: 'physics',
            widthUm: r.widthNm / 1000,
            minArea: 16,
            ref: null,
            minConfidence: 0.1,
            phase: scale(arr, 0),
            amplitude: scale(amp, 1),
          }).edges;
        }
        paint(canvas, width, height, (k) => lut[arr[k]]);
        if (walls) {
          // The lesson thumbnail is smaller than the data. Enlarge the marks
          // only for display, keeping the measured edge locations unchanged.
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = 'rgba(11, 18, 45, .36)';
          ctx.fillRect(0, 0, width, height);
          ctx.fillStyle = '#19ffdd';
          for (let k = 0; k < edges.length; k++)
            if (edges[k]) ctx.fillRect((k % width) - 1, Math.floor(k / width) - 1, 3, 3);
        }
        $('#scanKey').innerHTML =
          `<h3>${label} (${r.unit})</h3><div class="primer-ramp" style="background:linear-gradient(to right,${colors})"></div><div><span>${number(r.min, 1)}</span><span>${number(r.max, 1)}</span></div>`;
        display = { r, arr };
        update();
      } catch {
        if (!canvas.isConnected || request !== seq) return;
        panel.innerHTML = `<button class="link">${t('Retry loading map', '重新加载图像')}</button>`;
        $('button', panel).onclick = () => show(key);
      }
    }
    wireSwitch('pfmTopics', show);
    show('phase');
  }
  return function (lang) {
    const zh = lang === 'zh',
      t = (en, cn) => (zh ? cn : en);
    const data = inventory(),
      r = loops.find((v) => v.id === loopId),
      maps = imageIds.map((id) => images.find((v) => v.id === id));
    view.innerHTML = `<div class="overview" lang="${zh ? 'zh-CN' : 'en'}">
      ${summary(t, data)}
      <div class="primer-heading">
        <div><h2>${t('Reading ferroelectric measurements', '读懂铁电实验')}</h2>
        <p>${t('Polarization comes from a separation of positive and negative charge. In a ferroelectric, it can persist without a field and reverse under an opposing field.', '材料中正负电荷中心相对错开，就会产生极化。铁电材料在撤去电场后仍能保持极化，施加足够强的反向电场可以让极化翻转。')}</p></div>
        <div class="primer-language" role="group" aria-label="${t('Overview language', '总览语言')}">
          <a lang="en" href="#overview" ${zh ? '' : 'aria-current="page"'}>English</a>
          <a lang="zh-CN" href="#overview/zh" ${zh ? 'aria-current="page"' : ''}>中文</a>
        </div>
      </div>
      <div class="lessons">${loopPanel(t, r)}${pfmPanel(t, maps[0])}</div>
      <div class="primer-reading">
        <span>${t('The two examples use different samples of lead zirconate titanate (PZT).', '两个示例分别来自不同的锆钛酸铅（PZT）样品。')}</span>
        <span>${ext('https://eng.libretexts.org/Bookshelves/Materials_Science/TLP_Library_I/28%3A_Ferroelectric_Materials/28.4%3A_Switching_Polarisation', t('Polarization switching', '极化翻转入门'))}
        ${ext('https://pmc.ncbi.nlm.nih.gov/articles/PMC6458164/', t('PFM interpretation', 'PFM 解读综述'))}</span>
      </div>
    </div>`;
    $('#countGuide').onclick = () => countGuide(t, data);
    teachLoop(t, r);
    teachPFM(t, maps);
  };
})();
