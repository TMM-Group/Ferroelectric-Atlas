'use strict';
const blue = '#193fff',
  coral = '#ff6159',
  palette = [blue, '#008b80', '#9749d6', '#d67e0b'];
function bounds(points) {
  let lo = Infinity,
    hi = -Infinity,
    ly = Infinity,
    hy = -Infinity;
  for (let [x, y] of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    lo = Math.min(x, lo);
    hi = Math.max(x, hi);
    ly = Math.min(y, ly);
    hy = Math.max(y, hy);
  }
  return isFinite(lo) ? [lo, hi, ly, hy] : [-1, 1, -1, 1];
}
function tickScale(lo, hi, n, zoom) {
  if (lo === hi) {
    lo -= 1;
    hi += 1;
  }
  if (lo < 0 && hi > 0 && Math.min(hi, -lo) > 0.72 * Math.max(hi, -lo)) {
    hi = Math.max(-lo, hi);
    lo = -hi;
  }
  const middle = (lo + hi) / 2,
    span = (hi - lo) / zoom;
  let rough = span / n,
    exp = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].find((j) => j * exp >= rough * 0.91) || 10) * exp;
  let low = Math.floor((middle - span * 0.5) / step),
    high = Math.ceil((middle + span * 0.5) / step);
  if (zoom === 1) {
    if (lo - low * step < span * 0.013 && lo !== 0) low--;
    if (high * step - hi < span * 0.013 && hi !== 0) high++;
  }
  const ticks = Array.from({ length: Math.min(35, high - low + 1) }, (_, i) => (i + low) * step);
  return { ticks, lo: low * step, hi: high * step };
}
function tickText(t) {
  return t === 0
    ? '0'
    : (Math.abs(t) < 0.001 || Math.abs(t) >= 1e5 ? t.toExponential(1) : String(+t.toPrecision(6))).replace(
        /^-/,
        '−',
      );
}
function loopLines(r) {
  const p = r.points;
  let low = 0,
    high = 0;
  p.forEach(([x], i) => {
    if (x < p[low][0]) low = i;
    if (x > p[high][0]) high = i;
  });
  const a = Math.min(low, high),
    b = Math.max(low, high),
    first = low < high;
  return [p.slice(0, a + 1), p.slice(a, b + 1), p.slice(b)]
    .map((points, i) => ({ points, color: (i === 1) === first ? blue : coral }))
    .filter((l) => l.points.length > 1);
}
function svgPath(points, X, Y) {
  let d = '',
    move = true;
  for (let [x, y] of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      move = true;
      continue;
    }
    d += (move ? 'M' : 'L') + X(x).toFixed(2) + ' ' + Y(y).toFixed(2);
    move = false;
  }
  return d;
}
function chart(el, lines, opt = {}) {
  if (!el || !el.isConnected) return;
  const w = Math.max(el.clientWidth, 250),
    h = Math.max(el.clientHeight, 210),
    compact = w < 540 || h < 290;
  const f = compact ? 11 : 14,
    axis = compact ? 12 : 15;
  const pts = lines.flatMap((l) => l.points);
  let [xmin, xmax, ymin, ymax] = bounds(pts);
  const x = tickScale(xmin, xmax, compact ? 5 : 9, opt.zoom || 1),
    y = tickScale(ymin, ymax, compact ? 5 : 8, opt.zoom || 1);
  const left = (compact ? 32 : 42) + Math.max(...y.ticks.map((t) => tickText(t).length)) * f * 0.58,
    right = w - (compact ? 20 : 24),
    top = 17,
    bottom = h - (compact ? 49 : 58);
  const X = (v) => left + ((v - x.lo) / (x.hi - x.lo)) * (right - left),
    Y = (v) => bottom - ((v - y.lo) / (y.hi - y.lo)) * (bottom - top);
  const xx = X(0),
    yy = Y(0),
    id = 'plot' + Math.random().toString(36).slice(2, 9);
  const txt = (a, b, t, sz = f, anchor = 'middle', attrs = '') =>
    `<text x="${a}" y="${b}" text-anchor="${anchor}" font-size="${sz}" ${attrs}>${esc(t)}</text>`;
  const line = (x1, y1, x2, y2, style = 'stroke="#c4cfe0" stroke-dasharray="3 3"') =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${style}/>`;
  const solid = 'stroke="#232b3c" stroke-width="1.25"';
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(opt.title || 'Experimental response curve')}" font-family="Inter, Arial, sans-serif" fill="#121827"><rect width="100%" height="100%" fill="white"/><defs><clipPath id="${id}"><rect x="${left - 0.5}" y="${top - 1}" width="${right - left + 1}" height="${bottom - top + 2}"/></clipPath></defs>`;
  for (let v of x.ticks) {
    let a = X(v);
    svg +=
      line(a, top, a, bottom) + line(a, bottom, a, bottom + 5, solid) + txt(a, bottom + f + 8, tickText(v));
  }
  for (let v of y.ticks) {
    let b = Y(v);
    svg +=
      line(left, b, right, b) +
      line(left - 5, b, left, b, solid) +
      txt(left - 10, b + f * 0.35, tickText(v), f, 'end');
  }
  svg += line(left, top, left, bottom, solid) + line(left, bottom, right, bottom, solid);
  if (xx > left && xx <= right) svg += line(xx, top, xx, bottom, solid);
  if (yy > top && yy < bottom) svg += line(left, yy, right, yy, solid);
  svg +=
    txt((right + left) / 2, h - 7, opt.xlabel || 'Electric field (kV/cm)', axis) +
    txt(
      0,
      0,
      opt.ylabel || 'Polarization (μC/cm²)',
      axis,
      'middle',
      `transform="translate(${axis + 2} ${(bottom + top) / 2}) rotate(-90)"`,
    );
  svg += `<g clip-path="url(#${id})">`;
  for (const l of lines)
    svg += `<path fill="none" stroke="${l.color || blue}" stroke-width="${l.stroke || (compact ? 1.9 : 2.7)}" stroke-linejoin="round" stroke-linecap="round" d="${svgPath(l.points, X, Y)}"/>`;
  svg += '</g>';
  if (opt.markers) {
    const a = opt.markers;
    const placed = [];
    for (const [vx, vy, k, c, sx, sy] of [
      [0, a.prPos, 'Pᵣ⁺', coral, 1, -1],
      [0, a.prNeg, 'Pᵣ⁻', blue, -1, 1],
      [a.ecPos, 0, 'E꜀⁺', blue, 1, -1],
      [a.ecNeg, 0, 'E꜀⁻', coral, -1, 1],
    ]) {
      if (!Number.isFinite(vx) || !Number.isFinite(vy)) continue;
      const j = X(vx),
        m = Y(vy);
      if (j < left || j > right || m < top || m > bottom) continue;
      const value = number(vx || vy),
        caption = compact ? k : `${k} = ${value}`,
        len = caption.length * (compact ? 7 : 7.4) + 8;
      let dx = j + len + 27 > right ? -1 : j - len - 27 < left ? 1 : sx,
        dy = m < top + 29 ? 1 : m > bottom - 29 ? -1 : sy;
      let ex = j + (compact ? 12 : 23) * dx,
        ey = m + (compact ? 17 : 23) * dy;
      let lx = ex + (dx < 0 ? -len : 0);
      if (
        lx > left - 3 &&
        lx + len < right + 3 &&
        !placed.some(([px, py, pw]) => Math.abs(py - ey) < 20 && lx < px + pw && px < lx + len)
      ) {
        svg +=
          line(j, m, ex, ey, 'stroke="#4d5466" stroke-width="1.15"') +
          txt(
            ex + dx * 4,
            ey + 4,
            caption,
            compact ? 12 : 14,
            dx < 0 ? 'end' : 'start',
            'stroke="white" stroke-width="4" paint-order="stroke" font-weight="550"',
          );
        placed.push([lx, ey, len]);
      }
      svg += `<circle cx="${j}" cy="${m}" r="${compact ? 4 : 5.2}" fill="${c}" stroke="white" stroke-width="1.2"/>`;
    }
  }
  svg += '</svg>';
  el.innerHTML = svg + '<div class="tip"></div><i class="point"></i>';
  const tip = $('.tip', el),
    dot = $('.point', el);
  el.onpointermove = (ev) => {
    let rect = el.getBoundingClientRect(),
      x0 = ev.clientX - rect.left,
      y0 = ev.clientY - rect.top,
      dist = Infinity,
      p,
      color,
      label;
    for (let l of lines)
      for (let q of l.points) {
        const j = X(q[0]),
          m = Y(q[1]);
        if (j < left || j > right || m < top || m > bottom) continue;
        const d = (x0 - j) ** 2 + (y0 - m) ** 2;
        if (d < dist) {
          p = q;
          dist = d;
          color = l.color;
          label = l.label;
        }
      }
    if (!p || dist > 4900) {
      el.onpointerleave();
      return;
    }
    tip.innerHTML =
      (label ? `<b>${esc(label)}</b><br>` : '') +
      `${number(p[0], 3)} ${esc(opt.xunit || 'kV/cm')}<br>${number(p[1], 3)} ${esc(opt.yunit || 'μC/cm²')}`;
    tip.style.display = 'block';
    tip.style.left =
      Math.max(
        0,
        Math.min(w - tip.offsetWidth, X(p[0]) + 16 + (X(p[0]) > w * 0.61 ? -tip.offsetWidth - 32 : 0)),
      ) + 'px';
    tip.style.top = Math.max(0, Math.min(h - tip.offsetHeight, Y(p[1]) - 42)) + 'px';
    dot.style.cssText = `display:block;left:${X(p[0])}px;top:${Y(p[1])}px;background:${color || blue}`;
  };
  el.onpointerleave = () => {
    tip.style.display = dot.style.display = 'none';
  };
}
let plotObserver;
function observePlot(el, cb) {
  plotObserver?.disconnect();
  plotObserver = new ResizeObserver(() => cb());
  plotObserver.observe(el);
  cb();
}
function savePlot(filename, withLegend) {
  const el = $('#plot>svg').cloneNode(true),
    w = el.viewBox.baseVal.width,
    h = el.viewBox.baseVal.height;
  if (withLegend) {
    const extra = withLegend.length * 23 + 18;
    el.setAttribute('height', h + extra);
    el.setAttribute('viewBox', `0 0 ${w} ${h + extra}`);
    $('rect', el).setAttribute('height', h + extra);
    withLegend.forEach(([name, col], i) => {
      const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      label.setAttribute('x', 12);
      label.setAttribute('y', h + 20 + i * 23);
      label.setAttribute('font-size', Math.min(14, (w - 25) / (name.length * 0.61)));
      label.setAttribute('fill', col);
      label.textContent = name;
      el.append(label);
    });
  }
  const raw = new XMLSerializer().serializeToString(el);
  if (filename.endsWith('.svg')) return download(filename, raw, 'image/svg+xml;charset=utf-8');
  const im = new Image(),
    url = URL.createObjectURL(new Blob([raw], { type: 'image/svg+xml' }));
  im.onload = () => {
    let c = document.createElement('canvas');
    c.width = im.width * 3;
    c.height = im.height * 3;
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    saveCanvas(c, filename);
    URL.revokeObjectURL(url);
  };
  im.onerror = () => {
    URL.revokeObjectURL(url);
    toast('Image export failed. Please try SVG.');
  };
  im.src = url;
}
