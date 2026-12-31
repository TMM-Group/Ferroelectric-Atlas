// Compact PFM CNN inference. Layer indices, padding and coefficients match scripts/models.
(function (root) {
  'use strict';
  const TILE = 256;
  const HALO = 24; // Keep the same 4-pixel pooling grid on both sides of every tile.

  function check(condition) {
    if (!condition) throw new Error('Invalid PFM model. Reload to retrieve the matching weights.');
  }

  // Validate the shipped graphs once per image, before allocating any feature maps.
  function compile({ layers }) {
    check(Array.isArray(layers) && layers.length > 0 && layers.length <= 100);
    const channels = [1],
      strides = [1],
      last = [];
    const nodes = layers.map((layer, index) => {
      const { inputs, op, k, b, w, out } = layer;
      check(
        Array.isArray(inputs) &&
          inputs.length > 0 &&
          inputs.every((i) => Number.isInteger(i) && i >= 0 && i <= index),
      );
      const src = inputs[0];
      let n = channels[src],
        step = strides[src];
      check(inputs.every((i) => strides[i] === step));
      for (const i of inputs) last[i] = index;
      if (op === 'cat') n = inputs.reduce((total, i) => total + channels[i], 0);
      else if (op === 'add') check(inputs.length === 2 && channels[inputs[1]] === n);
      else {
        check(inputs.length === 1);
        if (op === 'conv') {
          check((k === 3 || k === 1) && Number.isInteger(out) && out > 0);
          check(Array.isArray(b) && b.length === out && b.every(Number.isFinite));
          check(Array.isArray(w) && w.length === n * k * k * out && w.every(Number.isFinite));
          n = out;
        } else if (op === 'maxpool') step *= 2;
        else if (op === 'up') step /= 2;
        else check(false);
      }
      check(n <= 64 && step >= 1 && step <= 4);
      channels.push(n);
      strides.push(step);
      return op === 'conv' ? { ...layer, w: Float32Array.from(w), b: Float32Array.from(b) } : layer;
    });
    check(channels.at(-1) === 1 && strides.at(-1) === 1);
    return { nodes, last };
  }

  // All tensors use planar channels. Materialize a zero border once per input
  // channel, keeping all bounds checks out of the inner 3x3 convolution.
  function convolve({ maps, w, h }, layer) {
    const { k, out, b, w: weights } = layer;
    const stride = w + 2;
    const result = Array.from({ length: out }, (_, i) => new Float32Array(w * h).fill(b[i]));
    const p = k === 3 ? new Float32Array(stride * (h + 2)) : null;
    for (let i = 0; i < maps.length; i++) {
      const a = maps[i];
      if (p) {
        for (let y = 0; y < h; y++) p.set(a.subarray(y * w, (y + 1) * w), (y + 1) * stride + 1);
      }
      for (let j = 0; j < out; j++) {
        const dst = result[j];
        const offset = (j * maps.length + i) * k * k;
        if (k === 1) {
          const v = weights[offset];
          for (let t = 0; t < dst.length; t++) dst[t] += a[t] * v;
          continue;
        }
        const [a0, a1, a2, b0, b1, b2, c0, c1, c2] = weights.subarray(offset, offset + 9);
        for (let y = 0, t = 0; y < h; y++) {
          for (let x = 0, u = y * stride; x < w; x++, t++, u++) {
            const v = u + stride,
              z = v + stride;
            dst[t] +=
              p[u] * a0 +
              p[u + 1] * a1 +
              p[u + 2] * a2 +
              p[v] * b0 +
              p[v + 1] * b1 +
              p[v + 2] * b2 +
              p[z] * c0 +
              p[z + 1] * c1 +
              p[z + 2] * c2;
          }
        }
      }
    }
    return { maps: result, w, h };
  }

  function resize({ maps, w, h }, up) {
    const sw = up ? w : w / 2,
      sh = up ? h : h / 2;
    const bigWidth = 2 * sw;
    const result = maps.map((a) => {
      const dst = new Float32Array(up ? 4 * sw * sh : sw * sh);
      for (let y = 0, i = 0; y < sh; y++)
        for (let x = 0, j = 2 * y * bigWidth; x < sw; x++, i++, j += 2) {
          if (up) dst[j] = dst[j + 1] = dst[j + bigWidth] = dst[j + bigWidth + 1] = a[i];
          else dst[i] = Math.max(a[j], a[j + 1], a[j + bigWidth], a[j + bigWidth + 1]);
        }
      return dst;
    });
    return { maps: result, w: up ? 2 * w : sw, h: up ? 2 * h : sh };
  }

  function forward({ nodes, last }, input, width, height) {
    check(width % 4 === 0 && height % 4 === 0 && width * height === input.length);
    const values = [{ maps: [input], w: width, h: height }];
    for (let i = 0; i < nodes.length; i++) {
      const layer = nodes[i],
        { inputs, op } = layer;
      const a = values[inputs[0]];
      let result;
      if (op === 'conv') result = convolve(a, layer);
      else if (op === 'cat') result = { ...a, maps: inputs.flatMap((n) => values[n].maps) };
      else if (op === 'add') {
        const b = values[inputs[1]];
        const maps = a.maps.map((x, j) => {
          const y = b.maps[j],
            z = new Float32Array(x.length);
          for (let t = 0; t < x.length; t++) z[t] = x[t] + y[t];
          return z;
        });
        result = { ...a, maps };
      } else result = resize(a, op === 'up');
      if (layer.relu) {
        check(op !== 'cat');
        for (const a of result.maps) for (let j = 0; j < a.length; j++) if (a[j] < 0) a[j] = 0;
      }
      values.push(result);
      for (const n of inputs) if (last[n] === i) values[n] = null;
    }
    const logits = values.at(-1).maps[0],
      prob = new Float32Array(logits.length);
    for (let i = 0; i < logits.length; i++) prob[i] = 1 / (1 + Math.exp(-logits[i]));
    return prob;
  }

  function contrast(gray) {
    const bins = new Uint32Array(256);
    for (let i = 0; i < gray.length; i++) bins[gray[i]]++;
    function level(rank) {
      let v = 0;
      while (bins[v] <= rank) rank -= bins[v++];
      return v;
    }
    const end = gray.length - 1;
    let low = level(Math.floor(0.02 * end)),
      high = level(Math.ceil(0.98 * end));
    if (low === high) {
      low = level(0);
      high = level(end);
    }
    if (low === high) throw new Error('AI segmentation requires an image with contrast.');
    const lut = Float32Array.from(bins, (_, i) => Math.max(0, Math.min(1, (i - low) / (high - low))));
    return { low, high, lut };
  }

  function mirror(i, n) {
    if (n === 1) return 0;
    const period = 2 * (n - 1),
      m = Math.abs(i) % period;
    return m < n ? m : period - m;
  }

  function predict(bundle, { model, gray, width, height }, progress = () => {}) {
    const n = width * height;
    if (
      !(gray instanceof Uint8Array || gray instanceof Uint8ClampedArray) ||
      ![width, height].every((v) => Number.isInteger(v) && v > 0 && v <= 8192) ||
      gray.length !== n ||
      n > 8388608
    )
      throw new Error('Expected an 8-bit grayscale map up to 8 megapixels and 8192 pixels per side.');
    check(model === 'unet' || model === 'reshed');
    check(bundle?.format === 'atlas-pfm-v1' && bundle.task === (model === 'unet' ? 'unet' : 'reshednet'));
    check(Array.isArray(bundle.models) && bundle.models.length === (model === 'unet' ? 1 : 3));
    const graphs = bundle.models.map(compile);
    const { low, high, lut } = contrast(gray);
    const prob = new Float32Array(n),
      spread = graphs.length > 1 ? new Float32Array(n) : null;
    const steps = Math.ceil(width / TILE) * Math.ceil(height / TILE) * graphs.length;
    let done = 0;
    for (let y = 0; y < height; y += TILE) {
      for (let x = 0; x < width; x += TILE) {
        const w = Math.min(TILE, width - x),
          h = Math.min(TILE, height - y);
        const tw = 4 * Math.ceil(w / 4) + 2 * HALO,
          th = 4 * Math.ceil(h / 4) + 2 * HALO;
        const patch = new Float32Array(tw * th);
        for (let j = 0; j < th; j++) {
          const row = mirror(y + j - HALO, height) * width;
          for (let i = 0; i < tw; i++) patch[j * tw + i] = lut[gray[row + mirror(x + i - HALO, width)]];
        }
        for (let m = 0; m < graphs.length; m++) {
          const p = forward(graphs[m], patch, tw, th);
          // Welford updates retain only the running mean and sum of squared deviations.
          for (let j = 0; j < h; j++) {
            let t = (y + j) * width + x,
              u = (j + HALO) * tw + HALO;
            for (let i = 0; i < w; i++, t++, u++) {
              const delta = p[u] - prob[t];
              prob[t] += delta / (m + 1);
              if (spread) spread[t] += delta * (p[u] - prob[t]);
            }
          }
          progress(++done / steps);
        }
      }
    }
    if (spread) for (let i = 0; i < n; i++) spread[i] = Math.sqrt(Math.max(0, spread[i] / graphs.length));
    return { prob, spread, low, high };
  }

  root.AtlasCNN = Object.freeze({ compile, forward, predict });
})(globalThis);
