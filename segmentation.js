/* Ferroelectric Atlas · PFM classifiers. Load core.js first for common region statistics. */
(function (root) {
  'use strict';
  const rad = Math.PI / 180;
  function check(value, low, high, message) {
    if (!Number.isFinite(value) || value < low || value > high) throw Error(message);
    return value;
  }
  function channel(values, n, name) {
    if (!values || values.length !== n) throw Error(name + ' must cover the same pixel grid as the image.');
  }

  // A clipped square neighborhood. Sliding column sums keep additional storage O(width).
  function adaptive(gray, w, h, { radius = 15, offset = 0 }, out) {
    if (!Number.isSafeInteger(radius) || radius < 1) throw Error('Use a positive whole-pixel radius.');
    check(offset, -255, 255, 'Use a gray-level offset between −255 and 255.');
    radius = Math.min(radius, Math.max(w, h));
    const sums = new Float64Array(w);
    for (let y = 0; y < Math.min(radius, h); y++) for (let x = 0; x < w; x++) sums[x] += gray[y * w + x];
    for (let y = 0; y < h; y++) {
      const rows = Math.min(y + radius + 1, h) - Math.max(0, y - radius);
      let total = 0;
      for (let x = 0; x < w; x++) {
        if (y > radius) sums[x] -= gray[(y - radius - 1) * w + x];
        if (y + radius < h) sums[x] += gray[(y + radius) * w + x];
        if (x < radius) total += sums[x];
      }
      for (let x = 0; x < w; x++) {
        if (x > radius) total -= sums[x - radius - 1];
        if (x + radius < w) total += sums[x + radius];
        const cols = Math.min(x + radius + 1, w) - Math.max(0, x - radius);
        const i = y * w + x;
        out[i] = gray[i] > total / (cols * rows) - offset;
      }
    }
  }

  // Two-component mixture on the exact 8-bit histogram. Shared variance ensures
  // that the brighter component has a single, monotone decision boundary.
  function mixture(gray, result) {
    const hist = new Uint32Array(256);
    let total = 0,
      squares = 0,
      lo = 255,
      hi = 0;
    for (const x of gray) {
      hist[x]++;
      total += x;
      squares += x * x;
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
    if (lo === hi) throw Error('Gaussian Mixture needs at least two distinct gray levels.');
    const n = gray.length;
    // Start with a deterministic two-means split before fitting soft memberships.
    const minGray = lo,
      maxGray = hi;
    let w0 = 0.5,
      var2 = 1,
      iterations = 0;
    for (; iterations < 100; iterations++) {
      let count = 0,
        sum = 0;
      const mid = (lo + hi) / 2;
      for (let x = 0; x < 256; x++) {
        if (!hist[x]) continue;
        const odds = ((x - mid) * (hi - lo)) / var2;
        const dark = iterations === 0 ? Number(x <= mid) : 1 / (1 + ((1 - w0) / w0) * Math.exp(odds));
        count += dark * hist[x];
        sum += dark * x * hist[x];
      }
      if (count < 1e-6 || n - count < 1e-6) throw Error('Gaussian Mixture could not resolve two classes.');
      const nextLo = sum / count,
        nextHi = (total - sum) / (n - count);
      const change = Math.max(Math.abs(nextLo - lo), Math.abs(nextHi - hi), Math.abs(count / n - w0));
      lo = nextLo;
      hi = nextHi;
      w0 = count / n;
      // Floor standard deviation at half a gray level for flat quantized peaks.
      var2 = Math.max(0.25, (squares - lo * sum - hi * (total - sum)) / n);
      if (change < 1e-5 && iterations > 0) break;
    }
    if (hi - lo < 1e-6) throw Error('The two fitted gray levels coincide. Try another method.');
    const boundary = (lo + hi) / 2 + (var2 * Math.log(w0 / (1 - w0))) / (hi - lo);
    if (boundary < minGray || boundary >= maxGray)
      throw Error('Gaussian Mixture fitted only one dominant class. Try another method.');
    result.threshold = Math.floor(boundary);
    result.gmm = {
      means: [lo, hi],
      weights: [w0, 1 - w0],
      sigma: Math.sqrt(var2),
      iterations: Math.min(100, iterations + 1),
    };
    if (iterations === 100) result.warnings.push('Gaussian Mixture reached the iteration limit.');
    if (hi - lo < 2 * result.gmm.sigma || boundary < lo || boundary > hi)
      result.warnings.push('Fitted classes overlap substantially. Check the mask against the original map.');
  }

  function physics({ phase, amplitude, ref, minConfidence = 0 }, out, result) {
    const n = out.length;
    channel(phase, n, 'Phase');
    if (amplitude != null) channel(amplitude, n, 'Amplitude');
    else result.warnings.push('Phase only. The confidence score cannot detect low amplitude.');
    const floor = Math.fround(check(minConfidence, 0, 1, 'Confidence must be between 0 and 1.'));
    let c = 0,
      s = 0,
      total = 0;
    for (let i = 0; i < n; i++) {
      if (!Number.isFinite(phase[i])) throw Error('Use finite phase angles in degrees.');
      const a = amplitude == null ? 1 : amplitude[i];
      if (!(a >= 0 && Number.isFinite(a))) throw Error('Amplitude must be finite and nonnegative.');
      const angle = (phase[i] % 180) * 2 * rad;
      c += a * Math.cos(angle);
      s += a * Math.sin(angle);
      total += a;
    }
    if (!total || !Number.isFinite(total)) throw Error('Amplitude has no usable signal.');
    result.strength = Math.min(1, Math.hypot(c, s) / total);
    if (ref == null) {
      if (result.strength < 1e-8) throw Error('Phase axis is undefined. Set a reference manually.');
      ref = Math.atan2(s, c) / (2 * rad);
      // Pick one representative of the unoriented axis, also for 90° round-off.
      if (ref >= 90 - 1e-10) ref = -90;
    } else if (!Number.isFinite(ref)) throw Error('Use a finite reference angle in degrees.');
    result.ref = ref;
    if (result.strength < 0.2)
      result.warnings.push('Weak phase alignment. Check the reference angle and the two-state assumption.');
    const avg = total / n;
    result.confidence = new Float32Array(n);
    result.excluded = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const projection = Math.cos(((phase[i] % 360) - (ref % 360)) * rad);
      const relative = amplitude == null ? 1 : Math.min(1, amplitude[i] / avg);
      result.confidence[i] = relative * Math.abs(projection);
      // Zero signal and exact quadrature cannot be assigned either sign.
      if (!relative || Math.abs(projection) < 1e-12 || result.confidence[i] < floor) {
        result.excluded[i] = 1;
        result.validCount--;
      } else out[i] = projection < 0;
    }
  }

  function prediction({ prob, spread, cutoff = 0.5, minConfidence = 0 }, out, result) {
    const n = out.length;
    channel(prob, n, 'Prediction');
    if (spread != null) channel(spread, n, 'Ensemble spread');
    result.cutoff = check(cutoff, 0, 1, 'Use a score cutoff between 0 and 1.');
    const limit = prob instanceof Float32Array ? Math.fround(cutoff) : cutoff;
    const floor = Math.fround(check(minConfidence, 0, 1, 'Confidence must be between 0 and 1.'));
    result.confidence = new Float32Array(n);
    if (floor > 0) result.excluded = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const p = check(prob[i], 0, 1, 'Model scores must be between 0 and 1.');
      const sd = spread == null ? 0 : check(spread[i], 0, 1, 'Invalid ensemble spread.');
      result.confidence[i] = Math.abs(2 * p - 1) * Math.max(0, 1 - 2 * sd);
      if (result.confidence[i] < floor) {
        result.excluded[i] = 1;
        result.validCount--;
      } else out[i] = p >= limit;
    }
  }

  // AtlasCore treats all unselected pixels as background. Recount interfaces
  // against valid background only, never along holes in the measurement.
  function validGeometry(stats, { validCount, excluded, warnings }, w, scale) {
    const { mask, edges } = stats;
    let sides = 0,
      area = 0;
    const n = mask.length;
    for (let i = 0; i < n; i++) {
      if (!mask[i]) continue;
      area++;
      const x = i % w;
      const k =
        (x > 0 && !mask[i - 1] && !excluded[i - 1]) +
        (x < w - 1 && !mask[i + 1] && !excluded[i + 1]) +
        (i >= w && !mask[i - w] && !excluded[i - w]) +
        (i < n - w && !mask[i + w] && !excluded[i + w]);
      sides += k;
      edges[i] = k > 0;
    }
    stats.fraction = validCount ? (100 * area) / validCount : null;
    stats.wallDensity = validCount ? sides / (validCount * scale) : null;
    if (!validCount) {
      stats.warnings = [];
      warnings.push('No valid pixels. Check the signal, confidence limit and reference.');
    } else if (!sides && area) {
      warnings.push('No boundary between opposite valid classes. Exclusions can interrupt interfaces.');
    }
  }

  /**
   * gray is an 8-bit row-major display channel. Physics consumes the original
   * phase in degrees and optional aligned amplitude. AI consumes precomputed
   * score maps. Both retain their original precision during classification.
   * Returns AtlasCore statistics plus a confidence map in [0,1] and a separate
   * exclusion mask when relevant. Excluded pixels are zero in both mask and
   * edges and do not contribute to validCount. With no valid area, fraction
   * and wallDensity are null. An unused scalar or channel is always null.
   */
  function run(gray, w, h, options = {}) {
    const n = w * h;
    if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w < 1 || h < 1 || n > 0x7fffffff)
      throw Error('Check image dimensions.');
    channel(gray, n, 'Gray levels');
    if (!(gray instanceof Uint8Array || gray instanceof Uint8ClampedArray))
      throw Error('Use an 8-bit grayscale image.');
    const { method = options.phase ? 'physics' : 'otsu', minArea = 16, widthUm = null } = options;
    if (!Number.isSafeInteger(minArea) || minArea < 1)
      throw Error('Use a positive whole-pixel minimum area.');
    const scale = widthUm == null || widthUm === '' ? 1 : Number(widthUm) / w;
    if (!(scale > 0 && scale * scale > 0 && Number.isFinite(n * scale * scale)))
      throw Error('Enter a positive, measurable scan width or leave it blank.');
    const info = {
      method,
      threshold: null,
      cutoff: null,
      gmm: null,
      ref: null,
      strength: null,
      confidence: null,
      excluded: null,
      validCount: n,
      warnings: [],
    };
    let input = gray;
    if (method === 'manual') {
      info.threshold = check(options.threshold, 0, 255, 'Enter a threshold between 0 and 255.');
    } else if (method === 'gmm') {
      mixture(gray, info);
    } else if (method !== 'otsu') {
      input = new Uint8Array(n);
      if (method === 'adaptive') adaptive(gray, w, h, options, input);
      else if (method === 'physics') physics(options, input, info);
      else if (method === 'unet' || method === 'reshed') prediction(options, input, info);
      else throw Error('Unknown segmentation method.');
    }

    // Retain a single implementation for connectivity, minimum area and calibration.
    const stats = root.AtlasCore.segment(input, w, h, {
      minArea,
      widthUm,
      threshold: input !== gray ? 0 : info.threshold,
    });
    if (input === gray) info.threshold = stats.threshold;
    if (info.validCount < n) validGeometry(stats, info, w, scale);
    return { ...stats, ...info, warnings: info.warnings.concat(stats.warnings) };
  }
  root.PfmAnalysis = Object.freeze({ run });
})(globalThis);
