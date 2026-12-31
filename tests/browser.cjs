/* Optional isolated browser regression suite. Requires Playwright and Chromium.
   Uses the repository files in memory and rejects all off-origin requests. */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const origin = 'https://atlas.test/';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 1518, height: 1036 }, acceptDownloads: true });
    let errors = [],
      data = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', (route) => {
      const url = route.request().url();
      if (!url.startsWith(origin)) {
        errors.push(url);
        return route.abort();
      }
      const p = url.slice(origin.length) || 'index.html';
      const file = path.resolve(root, p);
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) {
        errors.push('Missing asset ' + p);
        return route.abort();
      }
      return route.fulfill({ path: file });
    });
    page.setDefaultTimeout(6000);
    const shot = async (label) => {
      if (process.env.SHOT_DIR)
        await page.screenshot({ path: path.join(process.env.SHOT_DIR, label + '.png'), fullPage: true });
    };
    const go = async (selector) => page.locator(selector).click();
    async function download(selector, pattern) {
      const [dl] = await Promise.all([page.waitForEvent('download'), go(selector)]);
      assert.match(dl.suggestedFilename(), pattern);
      const blob = fs.readFileSync(await dl.path());
      assert.ok(blob.length > 40);
      return blob;
    }
    await page.goto(origin);
    await page.waitForSelector('#plot path');
    assert.equal(await page.locator('#series option').count(), 55);
    assert.equal(await page.locator('#plot circle').count(), 4);
    await shot('wide');
    await go('#compare');
    await page.locator('.picklist input').nth(3).check();
    await go('#update');
    assert.equal(await page.locator('.comparisons tbody tr').count(), 2);
    await go('#export');
    await download('[data-choice="2"]', /svg$/);
    await go('#clear');
    await go('#import');
    await page.setInputFiles('#uploadFile', {
      name: 'switching.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('Voltage (V),Charge (nC)\n-1,-2\n0.2,-2\n0.2,2\n1,2\n-0.2,2\n-0.2,-2\n-1,-2'),
    });
    await page.fill('#nm', '100');
    await page.fill('#area', '0.01');
    await go('#apply');
    await page.getByText('1.600', { exact: true }).waitFor({ state: 'visible' });
    await go('#export');
    await download('[data-choice="0"]', /csv$/);
    await go('a[data-tab="pfm"]');
    await page.waitForSelector('#stats dd');
    await shot('studio');
    const n = await page.locator('#stats').innerText();
    await go('[data-mode="mask"]');
    await go('#auto');
    await page.focus('#threshold');
    await page.keyboard.press('End');
    assert.notEqual(await page.locator('#stats').innerText(), n);
    await go('#inmap');
    await page.setInputFiles('#uploadFile', path.join(root, 'data/pfm/mixed-phase.png'));
    await page.getByText('Local import', { exact: true }).waitFor({ state: 'visible' });
    await page.fill('#width', '2');
    assert.equal(await page.locator('#stats').innerText(), n);
    await go('#outmap');
    await download('[data-choice="1"]', /png$/);
    await go('#spectra');
    await page.waitForSelector('#pixelplot path');
    await page.focus('#specmap');
    await page.keyboard.press('ArrowRight');
    assert.match(await page.locator('#pixel').innerText(), /x 31/);
    await go('#backmap');
    await page.waitForSelector('#stats dd');
    await go('a[data-tab="database"]');
    await page.fill('#query', 'PUND');
    assert.match(await page.locator('#num').innerText(), /2 of 80/);
    await go('#outdb');
    const bytes = await download('[data-choice="0"]', /zip$/);
    let pkg = require('../vendor/fflate.js').unzipSync(bytes);
    assert.equal(JSON.parse(new TextDecoder().decode(pkg['records.json'])).length, 2);
    await go('#resetdb');
    await go('#view-hzo-2023-a-pfm');
    await page.waitForSelector('#phasechart path');
    await go('#dismiss');
    await go('#view-sd-23473-103721');
    await go('#openRec');
    await page.waitForSelector('#plot path');
    for (let width of [390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      for (let [tab, marker] of [
        ['loops', '#plot path'],
        ['pfm', '#stats dd'],
        ['database', '#results td'],
      ]) {
        await go('a[data-tab="' + tab + '"]');
        await page.waitForSelector(marker);
        let overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        data.push([width, tab, overflow]);
        assert(overflow <= 1, JSON.stringify(data));
        if (width === 390) await shot('mobile-' + tab);
      }
    }
    assert.deepEqual(errors, []);
    console.log('Browser regression checks passed', data);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
