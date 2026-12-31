/* Ferroelectric Atlas · browser calculations. See METHODS.md for conventions. */
(function (root) {
  'use strict';

  // Intersection with one axis on a single sweep. A plateau or several roots
  // has no unique intercept. Repeated observations of the same point are OK.
  function intercept(branch, axis, eps, otherEps) {
    const values = [];
    let previous,
      inZero = false;
    for (const point of branch) {
      const x = point[axis],
        y = point[1 - axis];
      if (Math.abs(x) <= eps) {
        if (!inZero || Math.abs(values[values.length - 1] - y) > otherEps) values.push(y);
        inZero = true;
      } else {
        if (previous && !inZero && Math.sign(previous[axis]) !== Math.sign(x)) {
          const x0 = previous[axis],
            y0 = previous[1 - axis];
          values.push(y0 + (y - y0) * (-x0 / (x - x0)));
        }
        inZero = false;
      }
      previous = point;
    }
    return values.length === 1 ? values[0] : null;
  }

  function sweep(points, first, last, sign, eSpan, maxBacktrack = 0.15) {
    const data = [points[first]];
    let extremum = sign * points[first][0],
      backtrack = 0,
      maxDrop = 0,
      area = 0;
    for (let i = first; i !== last; ) {
      const a = points[i];
      i = (i + 1) % points.length;
      const b = points[i];
      data.push(b);
      extremum = Math.max(extremum, sign * b[0]);
      maxDrop = Math.max(maxDrop, extremum - sign * b[0]);
      backtrack += Math.max(0, sign * (a[0] - b[0]));
      // 1 (kV/cm) (µC/cm²) = 0.001 J/cm³.
      area += 0.0005 * (a[0] + b[0]) * (b[1] - a[1]);
    }
    return { data, area, valid: maxDrop <= 0.02 * eSpan && backtrack <= maxBacktrack * eSpan };
  }

  function analyze(points, { curatedUnipolar = false } = {}) {
    if (!Array.isArray(points) || points.length < 2)
      throw new Error('Provide at least two field–polarization pairs.');
    const out = {
      prPos: null,
      prNeg: null,
      ecPos: null,
      ecNeg: null,
      pMax: null,
      imprint: null,
      loss: null,
      wrec: null,
      eta: null,
      warnings: [],
    };
    const warn = (msg) => out.warnings.push(msg);
    let minE = Infinity,
      maxE = -Infinity,
      minP = Infinity,
      maxP = -Infinity,
      lo,
      hi;
    for (let i = 0; i < points.length; i++) {
      const pair = points[i];
      if (!pair || !Number.isFinite(pair[0]) || !Number.isFinite(pair[1])) {
        throw new Error('Check row ' + (i + 1) + '. Both E and P must be finite numbers.');
      }
      const e = pair[0],
        p = pair[1];
      if (e < minE) {
        minE = e;
        lo = i;
      }
      if (e > maxE) {
        maxE = e;
        hi = i;
      }
      minP = Math.min(minP, p);
      maxP = Math.max(maxP, p);
    }
    const dE = maxE - minE,
      dP = maxP - minP;
    out.pMax = Math.max(Math.abs(maxP), Math.abs(minP));
    if (!(dE > 0 && dP > 0 && Number.isFinite(dE * dP))) {
      warn('The field or polarization range is missing or invalid.');
      return out;
    }
    const first = points[0],
      last = points[points.length - 1];
    const gapE = Math.abs(first[0] - last[0]) / dE,
      gapP = Math.abs(first[1] - last[1]) / dP;
    const closed = gapE <= 0.02 && gapP <= 0.02;
    const bipolar = minE < -0.002 * dE && maxE > 0.002 * dE;
    // A known charge–discharge protocol can finish with residual polarization.
    // Start and stop at the recorded endpoints. Never integrate across their gap.
    const measured = curatedUnipolar === true;
    const positive = Math.abs(maxE) >= Math.abs(minE);
    const turn = positive ? hi : lo;
    if (measured && (bipolar || Math.max(Math.abs(first[0]), Math.abs(last[0])) > 0.02 * dE)) {
      warn('Unipolar storage requires one field polarity and both endpoints near zero field.');
      return out;
    }
    if (!closed && !measured) {
      warn('The trace is open. Select one complete cycle for energy analysis.');
      if (!bipolar) return out;
      // On an open bipolar trace, use only measured intersections, never the
      // implicit return path. A one-way sweep provides no branch pair.
      const zeroes = (axis) => {
        const eps = 1e-10 * (axis ? dP : dE);
        const values = [];
        let prev = -1;
        for (let i = 0; i < points.length; i++) {
          if (Math.abs(points[i][axis]) <= eps) continue;
          if (prev >= 0 && Math.sign(points[prev][axis]) !== Math.sign(points[i][axis])) {
            values.push(intercept(points.slice(prev, i + 1), axis, eps, 1e-10 * (axis ? dE : dP)));
          }
          prev = i;
        }
        return values.length === 2 && values.every(Number.isFinite)
          ? values.sort((a, b) => a - b)
          : [null, null];
      };
      [out.prNeg, out.prPos] = zeroes(0);
      [out.ecNeg, out.ecPos] = zeroes(1);
      if (out.ecPos !== null) out.imprint = (out.ecNeg + out.ecPos) / 2;
      return out;
    }

    const end = points.length - 1;
    const up = measured
      ? sweep(points, positive ? 0 : turn, positive ? turn : end, 1, dE, 0.25)
      : sweep(points, lo, hi, 1, dE);
    const down = measured
      ? sweep(points, positive ? turn : 0, positive ? end : turn, -1, dE, 0.25)
      : sweep(points, hi, lo, -1, dE);
    if (!up.valid || !down.valid) {
      warn('Multiple cycles or field reversals detected. Select one monotonic sweep in each direction.');
      return out;
    }
    const energyTol = 1e-12 * 0.001 * dE * dP;
    if (!measured) {
      if (Math.max(gapE, gapP) > 0.001) warn('A small endpoint gap was closed by a straight segment.');
      const work = up.area + down.area;
      out.loss = Math.abs(work) <= energyTol ? 0 : Math.abs(work);
      if (work < -energyTol)
        warn('Negative signed loop area. Verify acquisition order and polarization polarity.');
    }
    if (bipolar) {
      // Use higher and lower signed intercepts for each axis, independent of
      // clockwise/counterclockwise storage in digitized curves.
      const pair = (axis, label) => {
        const e = dE * 1e-10,
          p = dP * 1e-10;
        const a = intercept(up.data, axis, axis ? p : e, axis ? e : p);
        const b = intercept(down.data, axis, axis ? p : e, axis ? e : p);
        if (a === null || b === null) {
          warn('No unique ' + label + ' pair. Check offsets, noise and additional crossings.');
          return [null, null];
        }
        if (a * b > 0) warn('Both ' + label + ' intercepts have the same sign. Check the offset.');
        return [Math.min(a, b), Math.max(a, b)];
      };
      [out.prNeg, out.prPos] = pair(0, 'remanence');
      [out.ecNeg, out.ecPos] = pair(1, 'coercive field');
      if (out.ecPos !== null) out.imprint = (out.ecNeg + out.ecPos) / 2;
      return out;
    }

    // For a negative unipolar cycle the outward sweep runs toward lower E.
    const charge = positive ? up : down,
      release = positive ? down : up;
    if (!measured && Math.min(Math.abs(minE), Math.abs(maxE)) > 0.002 * dE) {
      warn('The sweep does not return to zero field. Storage metrics are unavailable.');
      return out;
    }
    const input = charge.area,
      recovered = -release.area;
    const peak = points[turn][1];
    const margin = (measured ? 0.02 : 0.002) * dE;
    const hasInterior = (branch) => branch.data.some(([e]) => e > minE + margin && e < maxE - margin);
    if (!hasInterior(charge) || !hasInterior(release)) {
      warn('Each storage branch must include at least one intermediate field sample.');
      return out;
    }
    if (
      input <= energyTol ||
      recovered < -energyTol ||
      recovered > input + energyTol ||
      Math.abs(peak - (positive ? maxP : minP)) > 0.02 * dP
    ) {
      warn(
        'Storage metrics require consistent charging and discharging branches. Check polarity, sequence and peak alignment.',
      );
      return out;
    }
    out.wrec = Math.max(0, Math.min(input, recovered));
    out.eta = 100 * (out.wrec / input);
    if (measured) {
      out.loss = input - out.wrec;
      warn('Unipolar storage uses only the measured branches. Loss equals input minus recovered energy.');
    }
    return out;
  }

  function otsu(histogram, n) {
    let total = 0,
      sum = 0,
      count = 0,
      best = -1,
      start = 0,
      end = 0;
    for (let i = 0; i < 256; i++) total += i * histogram[i];
    for (let i = 0; i < 255; i++) {
      count += histogram[i];
      sum += i * histogram[i];
      if (!count || count === n) continue;
      const delta = sum / count - (total - sum) / (n - count);
      const variance = count * (n - count) * delta * delta;
      if (variance > best) {
        best = variance;
        start = end = i;
      } else if (variance === best && !histogram[i]) end = i;
    }
    return best < 0 ? total / n : Math.floor((start + end) / 2);
  }

  function segment(gray, w, h, options = {}) {
    const n = w * h;
    if (
      !Number.isSafeInteger(w) ||
      !Number.isSafeInteger(h) ||
      w < 1 ||
      h < 1 ||
      n > 0x7fffffff ||
      !gray ||
      gray.length !== n
    )
      throw new Error('Check the grayscale image dimensions.');
    const histogram = new Uint32Array(256),
      warnings = [];
    for (let i = 0; i < n; i++) {
      const v = gray[i];
      if (!Number.isInteger(v) || v < 0 || v > 255)
        throw new Error('Use 8-bit grayscale values between 0 and 255.');
      histogram[v]++;
    }
    const auto = options.threshold == null || options.threshold === '';
    const threshold = auto ? otsu(histogram, n) : Math.round(Number(options.threshold));
    const calibrated = options.widthUm != null && options.widthUm !== '' && +options.widthUm !== 0;
    const scale = calibrated ? Number(options.widthUm) / w : 1;
    const minArea = Math.max(1, Math.ceil(Number(options.minArea ?? 1)));
    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 255)
      throw new Error('Threshold must be between 0 and 255.');
    if (!Number.isFinite(scale) || scale <= 0) throw new Error('Enter a positive scan width in µm.');
    if (!Number.isFinite(minArea)) throw new Error('Enter a minimum area in pixels.');
    const mask = new Uint8Array(n),
      edges = new Uint8Array(n);
    const queue = new Int32Array(n),
      diameters = [];
    let area = 0,
      borderCount = 0,
      diameterSum = 0,
      interfaces = 0;
    for (let i = 0; i < n; i++) mask[i] = gray[i] > threshold ? 1 : 0;

    // Mark visited pixels as 2. Leave rejected components at 0.
    for (let i = 0; i < n; i++) {
      if (mask[i] !== 1) continue;
      let tail = 1,
        border = false;
      queue[0] = i;
      mask[i] = 2;
      for (let pos = 0; pos < tail; pos++) {
        const j = queue[pos],
          x = j % w;
        if (!x || x === w - 1 || j < w || j >= n - w) border = true;
        if (x && mask[j - 1] === 1) {
          mask[j - 1] = 2;
          queue[tail++] = j - 1;
        }
        if (x < w - 1 && mask[j + 1] === 1) {
          mask[j + 1] = 2;
          queue[tail++] = j + 1;
        }
        if (j >= w && mask[j - w] === 1) {
          mask[j - w] = 2;
          queue[tail++] = j - w;
        }
        if (j < n - w && mask[j + w] === 1) {
          mask[j + w] = 2;
          queue[tail++] = j + w;
        }
      }
      if (tail < minArea) {
        for (let p = 0; p < tail; p++) mask[queue[p]] = 0;
      } else {
        area += tail;
        if (border) borderCount++;
        const diameter = 2 * Math.sqrt(tail / Math.PI) * scale;
        diameterSum += diameter;
        diameters.push(diameter);
      }
    }
    for (let i = 0; i < n; i++) {
      if (mask[i] === 0) continue;
      mask[i] = 1;
      const x = i % w;
      const k =
        (x > 0 && !mask[i - 1]) +
        (x < w - 1 && !mask[i + 1]) +
        (i >= w && !mask[i - w]) +
        (i < n - w && !mask[i + w]);
      interfaces += k;
      edges[i] = k > 0 ? 1 : 0;
    }
    if (!area || area === n)
      warnings.push('No internal contrast boundary detected. Check the threshold and minimum area.');
    else if (borderCount)
      warnings.push('Regions touching the scan border are included. Their sizes may be truncated.');
    return {
      mask,
      edges,
      threshold,
      fraction: (100 * area) / n,
      count: diameters.length,
      meanDiameter: diameters.length ? diameterSum / diameters.length : null,
      wallDensity: interfaces / (n * scale),
      diameters,
      warnings,
    };
  }

  function fields(line, delimiter) {
    if (delimiter === ' ') {
      // Keep unit labels and the common two-word field label together.
      return line
        .trim()
        .replace(/electric\s+field/gi, 'Electric\u00a0Field')
        .replace(/[ \t]+(?=[[(])/g, '\u00a0')
        .split(/[ \t]+/)
        .map((s) => s.replace(/\u00a0/g, ' '));
    }
    if (!line.includes('"')) return line.split(delimiter).map((s) => s.trim());
    const cells = [];
    let cell = '',
      quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = !quoted;
      } else if (!quoted && ch === delimiter) {
        cells.push(cell.trim());
        cell = '';
      } else cell += ch;
    }
    cells.push(cell.trim());
    return cells;
  }

  function numeric(cell, delimiter) {
    const s = cell
      .trim()
      .replace(/−/g, '-')
      .replace(/[dD]([+-]?\d+)$/, 'e$1');
    if (!s) return NaN;
    const value = Number(delimiter === ',' ? s : s.replace(',', '.'));
    return Number.isFinite(value) ? value : NaN;
  }

  function parseTable(text) {
    if (typeof text !== 'string') throw new Error('Provide a numeric text table.');
    const lines = text
      .replace(/^\uFEFF/, '')
      .split(/\r\n|\n|\r/)
      .filter((s) => s.trim().length);
    const candidates = [];
    // Infer the dominant numeric block rather than treating instrument metadata
    // or the first two numbers in a file as experimental observations.
    const probe =
      lines.length <= 500
        ? lines
        : lines
            .slice(0, 150)
            .concat(
              lines.slice(-150),
              lines.slice(Math.floor(lines.length / 2), Math.floor(lines.length / 2) + 150),
            );
    for (const sep of ['\t', ';', ',', ' ']) {
      const tally = new Map();
      for (const line of probe) {
        if (line.trim().startsWith('#')) continue;
        const cells = fields(line, sep);
        if (cells.length < 2) continue;
        // Decimal commas separated by whitespace would split a single real
        // value across columns if interpreted as CSV.
        if (sep === ',' && /^\s*[+-]?\d+,\d+\s+[+-]?\d+,\d+/.test(line)) continue;
        const num = cells.reduce((n, s) => n + Number(Number.isFinite(numeric(s, sep))), 0);
        if (num >= 2) tally.set(cells.length, (tally.get(cells.length) || 0) + 1);
      }
      for (const [width, score] of tally) candidates.push({ sep, width, score });
    }
    candidates.sort((a, b) => b.score - a.score);
    if (!candidates.length)
      throw new Error('No numeric data found. Provide at least two columns of numbers.');
    const { sep, width } = candidates[0];
    const rows = [],
      counts = new Uint32Array(width);
    const normal = (s) => s.toLowerCase().replace(/[\s._-]+/g, '');
    const xLabels = [
      /electricfield|^efield|^field|电场|^e($|[(\[/]|[kmg]?v)/,
      /[kmg]?v\/(cm|m|nm)/,
      /voltage|电压|^v($|[(\[/])/,
    ];
    const yLabels = [/polari[sz]ation|极化|^p($|[(\[/]|[µuμ]?c)/, /[µuμ]?c\/(cm|m)/];
    let headers = null,
      firstRow = -1,
      start = 0;
    // An explicit E/P header takes precedence over numeric metadata such as
    // date and range records that happen to have the same number of fields.
    for (let i = 0; i < Math.min(1000, lines.length); i++) {
      const guess = fields(lines[i].replace(/^\s*#\s*/, ''), sep);
      if (guess.length !== width) continue;
      const keys = guess.map(normal);
      if (
        !xLabels.some((re) => keys.some((k) => re.test(k))) ||
        !yLabels.some((re) => keys.some((k) => re.test(k)))
      )
        continue;
      headers = guess;
      start = i + 1;
      const units = fields((lines[start] || '').replace(/^\s*#\s*/, ''), sep);
      if (
        units.length === width &&
        units.some((s) => /[vc]\s*\/\s*(?:cm|m|nm)/i.test(s)) &&
        !units.some((v) => Number.isFinite(numeric(v, sep)))
      ) {
        headers = headers.map((v, j) => (units[j] ? v + ' (' + units[j] + ')' : v));
        start++;
      }
      break;
    }
    for (let i = start; i < lines.length; i++) {
      const line = lines[i];
      if (line.trim().startsWith('#')) continue;
      const cells = fields(line, sep);
      if (cells.length !== width) continue;
      const numbers = cells.map((s) => numeric(s, sep));
      const num = numbers.reduce((n, s) => n + Number(Number.isFinite(s)), 0);
      if (!num || (firstRow < 0 && num < 2)) continue;
      if (firstRow < 0) firstRow = i;
      numbers.forEach((v, j) => {
        if (Number.isFinite(v)) counts[j]++;
      });
      rows.push(numbers);
    }
    if (!rows.length) throw new Error('No numeric data found after the column labels.');
    for (let i = firstRow - 1; !headers && i >= 0 && i >= firstRow - 5; i--) {
      const guess = fields(lines[i].replace(/^\s*#\s*/, ''), sep);
      if (guess.length === width && guess.some((s) => /[A-Za-z\u3400-\u9fff]/.test(s))) {
        headers = guess;
        break;
      }
    }
    headers = Array.from({ length: width }, (_, j) => headers?.[j] || 'Column ' + (j + 1));
    const clean = headers.map(normal);
    const available = Array.from({ length: width }, (_, i) => i).filter((i) => counts[i] > 0);
    const firstMatching = (patterns) => {
      for (const re of patterns) {
        const i = available.find((j) => re.test(clean[j]));
        if (i !== undefined) return i;
      }
      return -1;
    };
    let xIndex = firstMatching(xLabels);
    let yIndex = firstMatching(yLabels);
    if (xIndex < 0) xIndex = available.find((i) => i !== yIndex);
    if (yIndex < 0 || xIndex === yIndex) yIndex = available.find((i) => i !== xIndex);
    return { headers, rows, xIndex, yIndex };
  }

  root.AtlasCore = Object.freeze({ analyze, segment, parseTable });
})(globalThis);
