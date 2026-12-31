'use strict';
importScripts('ai.js?v=0.2.0');

self.onmessage = async ({ data }) => {
  try {
    const file = data.model === 'unet' ? 'unet' : data.model === 'reshed' ? 'reshednet' : null;
    if (!file) throw new Error('Unknown PFM model.');
    self.postMessage({ progress: 0 });
    const response = await fetch('models/' + file + '.json?v=0.2.0', { mode: 'same-origin' });
    if (!response.ok) throw new Error('Unable to load the PFM weights. Check your connection and retry.');
    const result = AtlasCNN.predict(await response.json(), data, (progress) =>
      self.postMessage({ progress }),
    );
    const transfer = [result.prob.buffer];
    if (result.spread) transfer.push(result.spread.buffer);
    self.postMessage(result, transfer);
  } catch (error) {
    self.postMessage({ error: error.message || 'PFM inference failed.' });
  }
};
