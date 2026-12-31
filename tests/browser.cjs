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
      const p = new URL(url).pathname.slice(1) || 'index.html';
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
    await go('#zoom');
    assert.equal(await page.locator('#zoom').getAttribute('aria-label'), 'Zoom out');
    await go('#zoom');
    await go('#expand');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.expanded').count(), 0);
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
    await go('#expandDetails');
    assert.equal(
      await page.locator('#more a').first().getAttribute('href'),
      'https://doi.org/10.5281/zenodo.1482091',
    );
    await go('#info');
    assert.match(await page.locator('#dialogTitle').innerText(), /Image processing methods/);
    assert.match(await page.locator('.settings').innerText(), /Otsu/);
    assert.match(await page.locator('.settings').innerText(), /3.906 nm/);
    await shot('methods');
    await go('#dismiss');
    const n = await page.locator('#stats').innerText();
    await go('[data-mode="mask"]');
    await go('#auto');
    await page.focus('#threshold');
    await page.keyboard.press('End');
    assert.notEqual(await page.locator('#stats').innerText(), n);
    await go('#info');
    assert.match(await page.locator('.settings').innerText(), /Manual · gray > 255/);
    await go('#dismiss');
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
    await go('#outmap');
    const spectrum = await download('[data-choice="0"]', /csv$/);
    assert.equal(spectrum.toString().trim().split(/\r?\n/).length, 97);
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
    await go('a[data-tab="sources"]');
    await page.waitForSelector('#contact');
    await shot('sources');
    assert.equal(await page.locator('.source-row').count(), 4);
    assert.equal(await page.locator('.source-files a').count(), 6);
    assert.equal(await page.locator('.source-row li a[href^="https://doi.org/"]').count(), 7);
    assert.equal(await page.locator('#contact a[href="https://tmm-group.github.io/"]').count(), 1);
    assert.equal(await page.locator('#contact a[href="mailto:gtang@bit.edu.cn"]').count(), 1);
    assert.equal(await page.locator('#bibtex').getAttribute('download'), 'ferroelectric-atlas.bib');
    const bib = await page.locator('#bibtex').evaluate(async (a) => (await fetch(a.href)).text());
    for (const url of await page
      .locator('.source-row li a')
      .evaluateAll((links) => links.map((a) => a.href))) {
      assert(bib.toString().toLowerCase().includes(url.toLowerCase()), url);
    }
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    for (const id of ['citation', 'thanks']) {
      await go('[data-copy="' + id + '"]');
      assert.equal(
        await page.evaluate(() => navigator.clipboard.readText()),
        await page.locator('#' + id).textContent(),
      );
    }
    for (let [width, height] of [
      [1024, 600],
      [1280, 640],
      [1280, 720],
      [1366, 768],
      [1440, 900],
      [1536, 730],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width, height });
      for (let [tab, marker, panel] of [
        ['loops', '#plot path', '.graph'],
        ['pfm/mixed-phase', '#stats dd', '.mapbox'],
        ['pfm/beps', '#pixelplot path', '.specgrid'],
      ]) {
        await page.evaluate((hash) => {
          location.hash = hash;
        }, tab);
        await page.waitForSelector(marker);
        const box = await page.locator(panel).boundingBox();
        const bottom = Math.ceil(box.y + box.height);
        if (width === 1280 && height === 720) await shot('laptop-' + tab.replace('/', '-'));
        assert(bottom <= height, JSON.stringify({ width, height, tab, bottom }));
      }
    }
    await go('#backmap');
    await page.waitForSelector('#stats dd');
    for (let width of [320, 390, 500, 641, 768, 930, 1024, 1121, 1280, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      for (let [tab, marker] of [
        ['loops', '#plot path'],
        ['pfm', '#stats dd'],
        ['database', '#results td'],
        ['sources', '#contact'],
      ]) {
        await go('a[data-tab="' + tab + '"]');
        await page.waitForSelector(marker);
        assert.equal(await page.locator('#view .heading, #view h1').count(), 0);
        assert.equal(await page.locator('nav a[aria-current]').getAttribute('data-tab'), tab);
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
