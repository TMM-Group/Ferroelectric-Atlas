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
    page.setDefaultTimeout(15000);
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
    await page.waitForSelector('#primerPlot .trace');
    assert.equal(await page.getAttribute('nav [aria-current]', 'data-tab'), 'overview');
    assert.match(await page.innerText('#overview-title'), /Experimental records/i);
    assert.equal(await page.innerText('.inv-head strong'), '1,995');
    assert.match(await page.innerText('.inv-foot'), /348.*digitized.*121.*DOI/s);
    await go('#countGuide');
    assert.match(await page.innerText('.overview-guide'), /3,600 locations.*96 bias steps/s);
    await go('#dismiss');
    const topic = async (id, key) => {
      await go('#' + id + ' [data-topic="' + key + '"]');
      assert.equal(await page.getAttribute('#' + id + ' [aria-pressed="true"]', 'data-topic'), key);
    };
    const loopLabels = () => page.locator('#primerPlot .callout').allTextContents();
    assert.match((await loopLabels()).join(' '), /43\.4.*42\.9/);
    await topic('loopTopics', 'ec');
    assert.match((await loopLabels()).join(' '), /11\.9.*10\.7/);
    await topic('loopTopics', 'loss');
    assert.match((await loopLabels()).join(' '), /2\.06 J\/cm³/);
    await topic('loopTopics', 'pr');
    await page.waitForSelector('#pointReadings:has-text("179.3")');
    const initialPair = await page.innerText('#pointReadings');
    await shot('overview');
    await page.locator('#primerMap').click({ position: { x: 31, y: 42 } });
    assert.notEqual(await page.innerText('#pointReadings'), initialPair);
    await go('#resetPoint');
    assert.equal(await page.innerText('#pointReadings'), initialPair);
    const xB = () => page.locator('#pointB').evaluate((el) => el.style.left);
    const initialX = await xB();
    await page.press('#primerMap', 'ArrowRight');
    assert.notEqual(await xB(), initialX);
    await go('#resetPoint');
    for (const [key, unit, id] of [
      ['amp', 'a.u.', 'amplitude'],
      ['height', 'nm', 'topography'],
      ['edges', '179.3°', 'phase'],
      ['phase', '179.3°', 'phase'],
    ]) {
      await topic('pfmTopics', key);
      await page.waitForSelector('#pointReadings:has-text("' + unit + '")');
      assert.equal(await page.getAttribute('#tryPFM', 'href'), '#pfm/mixed-' + id);
      assert.equal(await xB(), initialX);
      if (key === 'edges' || key === 'phase') {
        const hasOverlay = await page.locator('#primerMap').evaluate((canvas) => {
          const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
          return pixels.some(
            (v, i) => i % 4 === 1 && v === 255 && pixels[i - 1] === 25 && pixels[i + 1] === 221,
          );
        });
        assert.equal(hasOverlay, key === 'edges');
      }
    }
    await page.goto(origin + '#overview/zh');
    await page.waitForSelector('#overview-title:has-text("实验")');
    assert.match(await page.innerText('#loopNote'), /极化/);
    await go('a[data-tab="overview"]');
    await page.waitForSelector('#overview-title:has-text("Experimental")');
    const counts = {
      loops: 571,
      pv: 291,
      ie: 17,
      maps: 780,
      spec: 315,
      grid: 1,
      pr: 14,
      pund: 5,
      relative: 1,
    };
    assert.equal(await page.locator('.inv-group [data-kind]').count(), Object.keys(counts).length);
    for (const [kind, n] of Object.entries(counts)) {
      const link = '.inv-group [data-kind="' + kind + '"]';
      assert.equal(await page.innerText(link + ' b'), String(n));
      await go(link);
      assert.equal(await page.inputValue('#kind'), kind);
      assert.equal(await page.innerText('#num'), n + ' of 1995 records');
      await go('a[data-tab="overview"]');
    }
    for (const [key, total] of [
      ['archive', '348 of 348 records'],
      ['studies', '121 of 121 studies'],
    ]) {
      await go('a[href="#database/kind/' + key + '"]');
      await page.waitForSelector('#num:has-text("' + total + '")');
      await go('a[data-tab="overview"]');
    }
    await go('a[href="#database/kind/all"]');
    assert.equal(await page.innerText('#num'), '1995 of 1995 records');
    await go('a[data-tab="loops"]');
    await page.waitForSelector('#plot path');
    const logo = page.locator('.brand img');
    await logo.evaluate((image) => image.decode());
    assert.equal(await logo.getAttribute('src'), await page.locator('link[rel="icon"]').getAttribute('href'));
    assert.match(await page.locator('[data-tab="loops"]').textContent(), /P–E Loop Analyzer/);
    assert.equal(await page.locator('#series option').count(), 571);
    assert.equal(await page.locator('#plot circle').count(), 4);
    await shot('wide');
    const filterOptions = async (id, q) => {
      await go('atlas-select:has(#' + id + ') .pick-trigger');
      await page.fill('.picker input', q);
      assert.equal(await page.locator('.picker input').evaluate((el) => el === document.activeElement), true);
      return page.locator('.pick-list [role="option"]').count();
    };
    assert.equal(await filterOptions('series', 'MgO:LiNbO3'), 4);
    await page.fill('.picker input', '___nomatch___');
    assert.equal(await page.locator('.pick-list [role="option"]').count(), 0);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.picker').count(), 0);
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
    assert.match(await page.locator('.settings').innerText(), /Physics-based.*24.24.*0.10/);
    assert.match(await page.locator('.settings').innerText(), /3.906 nm/);
    await shot('methods');
    await go('#dismiss');
    const results = () => page.locator('#stats').innerText();
    const mode = (key) => go('[data-seg="' + key + '"]');
    assert.match(await results(), /89.20 %/);
    assert.match(await results(), /27.21 %/);
    await go('#quality');
    assert.match(await page.locator('#range').innerText(), /Confidence/);
    await go('[data-mode="mask"]');
    assert.match(await page.locator('#range').innerText(), /Excluded/);
    await page.focus('#confidence');
    await page.keyboard.press('Home');
    assert.match(await results(), /26.51 %/);
    await go('#useAmp');
    assert.match(await page.locator('#scanWarnings').innerText(), /Phase only/);
    await go('#autoRef');
    await page.fill('#reference', '0');
    await go('#outmap');
    const settings = await download('[data-choice="3"]', /csv$/);
    assert.match(settings.toString(), /Unit weights/);
    await go('#outmap');
    await download('[data-choice="4"]', /valid.png$/);
    await mode('ai');
    await page.waitForSelector('#stats dd');
    assert.match(await results(), /Bright area/);
    await go('#quality');
    assert.match(await page.locator('#range').innerText(), /Region score/);
    await page.selectOption('#model', 'reshed');
    await page.waitForSelector('#stats dd');
    assert.match(await results(), /Wall pixel fraction/);
    assert.doesNotMatch(await results(), /diameter/i);
    assert.match(page.url(), /#pfm\/mixed-phase\/reshed$/);
    await go('#spreadView');
    assert.match(await page.locator('#range').innerText(), /Ensemble SD/);
    await go('#outmap');
    await download('[data-choice="5"]', /spread.png$/);
    await page.selectOption('#model', 'unet');
    await mode('classical');
    assert.match(await results(), /25.71 %/);
    await page.selectOption('#algorithm', 'adaptive');
    await page.fill('#radius', '0');
    assert.equal(await page.isDisabled('#outmap'), true);
    await page.fill('#radius', '9');
    await page.fill('#offset', '-2');
    assert.equal(await page.isDisabled('#outmap'), false);
    await page.selectOption('#algorithm', 'gmm');
    assert.match(await page.locator('#gmmInfo').innerText(), /Gray peaks/);
    await page.selectOption('#algorithm', 'otsu');
    const n = await results();
    await go('[data-mode="mask"]');
    await page.selectOption('#algorithm', 'manual');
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
    await mode('physics');
    await go('#pairPhase');
    await page.fill('#phaseBlack', '-90');
    await page.fill('#phaseWhite', '270');
    await page.setInputFiles('#ampFile', path.join(root, 'data/pfm/before-amplitude.png'));
    await go('#phaseApply');
    await page.getByText(/must match the phase grid/).waitFor();
    await page.setInputFiles('#ampFile', path.join(root, 'data/pfm/mixed-amplitude.png'));
    await go('#phaseApply');
    await page.waitForSelector('[data-seg="physics"][aria-pressed="true"]');
    await page.locator('#stats dd').filter({ hasText: '87.70 %' }).waitFor();
    assert.equal(await page.isChecked('#useAmp'), true);
    await go('#inmap');
    await page.selectOption('#fileKind', 'phase');
    const gridFile = (name, body) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(body) });
    await page.setInputFiles('#uploadFile', gridFile('phase.csv', '0,180\n-1'));
    await page.getByText(/Unequal column/).waitFor();
    await page.setInputFiles('#uploadFile', gridFile('phase.csv', '0,180,180\n0,-180,360'));
    await page.setInputFiles('#ampFile', gridFile('mag.csv', '1,2,0\n1,2,1'));
    await go('#phaseApply');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await page.waitForSelector('#pfmmap[width="3"]');
    await page.fill('#minpix', '1');
    assert.match(await results(), /83.33 %/);
    assert.match(await results(), /40.00 %/);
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
    const nPund = parseInt(await page.locator('#num').innerText());
    assert.ok(nPund >= 11);
    assert.match(await page.locator('#num').innerText(), /of 1995 records/);
    await go('#outdb');
    const bytes = await download('[data-choice="0"]', /zip$/);
    let pkg = require('../vendor/fflate.js').unzipSync(bytes);
    assert.equal(JSON.parse(new TextDecoder().decode(pkg['records.json'])).length, nPund);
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
    assert.equal(await page.locator('[data-credit]').count(), 121);
    assert.equal(await page.locator('.credit-jump').count(), 89);
    await page.fill('#searchCredits', '10.17632/pcc2c4d3rm.1');
    assert.equal(await page.locator('.credit-jump').count(), 1);
    await go('.credit-jump');
    await page.waitForSelector('#num');
    assert.match(await page.innerText('#num'), /^210 of 1995/);
    await go('a[data-tab="sources"]');
    await page.waitForSelector('#contact');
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
    // Exercise records that require a point bundle or a PNG from a ZIP.
    const visit = async (fragment, selector) => {
      await page.goto(origin + '#' + fragment);
      await page.waitForSelector(selector);
    };
    await visit('database', '#results td');
    await go('#resetdb');
    assert.equal(await filterOptions('source', 'Proksch'), 1);
    await page.keyboard.press('Enter');
    assert.match(await page.innerText('#num'), /^400 of/);
    await go('#resetdb');
    await page.fill('#query', 'PZT HH 0032');
    assert.match(await page.innerText('#num'), /^2 of/);
    await go('#resetdb');
    await page.waitForFunction(() => document.querySelector('img[data-preview]')?.naturalWidth > 0);
    await shot('new-database');
    await go('#view-bto-island-3-v-phase');
    await page.waitForFunction(() => document.querySelector('.fullscan')?.naturalWidth === 215);
    const mapPNG = await download('#getRecord', /\.png$/);
    assert.equal(mapPNG[0], 137);
    await go('#openRec');
    await page.waitForSelector('#stats dd');
    assert.equal(await page.isChecked('#useAmp'), true);
    await shot('new-pfm');
    assert.equal(await filterOptions('scan', 'PZT HH 32'), 2);
    await page.fill('.picker input', 'HH 0032 amp');
    await page.keyboard.press('Enter');
    await page.waitForFunction(
      () =>
        document.querySelector('#scan')?.value === 'pzt-hh-0032-amplitude' &&
        !!document.querySelector('#stats dd'),
    );
    await visit('pfm/bfo-be-phase', '#pfmmap[aria-label*="outline"]');
    await page.waitForFunction(
      () =>
        document.querySelector('#scan')?.value === 'bfo-be-phase' && !!document.querySelector('#stats dd'),
    );
    assert.equal(await page.inputValue('#width'), '');
    await visit('database/vec-pzt111-00-before', '#vectorSite');
    assert.equal(await page.locator('#vectorSite option').count(), 36);
    assert.equal(await filterOptions('vectorSite', '(5, 5)'), 1);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#dialog').isVisible(), true);
    assert.equal(await page.locator('.vector-nav [data-rec]').count(), 4);
    await go('[data-rec="vec-pzt111-00-left"]');
    await page.waitForSelector('#phasechart path');
    assert.match(await page.locator('#dialogTitle').innerText(), /Left/);
    await shot('new-vector');
    await go('#dismiss');
    await visit('database/psn-000-175', '#mini path');
    assert.match(await page.locator('#mini').innerText(), /source units/);
    await go('#dismiss');
    await visit('database/archive', '#results tr[data-id^="trace-"]');
    await go('#results tr:first-child .name');
    await page.waitForSelector('#mini path');
    assert.equal(await page.locator('#openRec').count(), 0);
    await go('#dismiss');
    await go('.dbtabs a[href="#database/studies"]');
    await page.waitForSelector('.studyrow');
    await shot('new-studies');
    await page.selectOption('#coverage', 'external');
    assert.match(await page.locator('#num').innerText(), /^32 of 121/);
    assert.equal(await page.locator('[data-doi]').count(), 0);
    await go('#resetdb');
    await page.fill('#query', '10.17632/pcc2c4d3rm.1');
    await go('[data-doi="10.17632/pcc2c4d3rm.1"]');
    await page.waitForSelector('#results td');
    assert.match(await page.locator('#num').innerText(), /^210 of 1995/);
    await page.fill('#query', 'psn-000-175');
    await go('#outdb');
    const one = JSON.parse((await download('[data-choice="2"]', /json$/)).toString());
    assert.equal(one.length, 1);
    assert.equal(one[0].points.length, 101);
    assert.ok(!one[0].bundle && !one[0].preview && one[0].licenseUrl);
    await page.fill('#query', 'bto-island-3-v-phase');
    await go('#outdb');
    const pngZip = require('../vendor/fflate.js').unzipSync(await download('[data-choice="0"]', /zip$/));
    assert.deepEqual(Buffer.from(pngZip['pfm/bto-island-3-v-phase.png']), mapPNG);
    await visit('loops/nc-relaxor-uni-95', '#plot path');
    assert.match(await page.locator('.params').innerText(), /20\.711/);
    await shot('new-storage');
    await visit('loops/nc-knn-s13a-t-0bht-0p4', '#plot path');
    await page.waitForFunction(() => document.querySelector('#series')?.value === 'nc-knn-s13a-t-0bht-0p4');
    assert.equal(await page.locator('#plot circle').count(), 0);
    await go('#compare');
    await page.fill('#filterCompare', 'MgO:LiNbO3');
    assert.equal(await page.locator('.picklist label:visible').count(), 4);
    await go('.picklist input[value="mgo-ln-a1"]');
    await go('#update');
    await page.waitForSelector('.comparisons tbody tr');
    await page.goto('about:blank');
    await page.goto(origin + '#loops');
    await page.waitForSelector('#plot path');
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
      const brand = await page.locator('.brand').boundingBox();
      const next = await page.locator(width > 920 ? 'nav' : '.endbar').boundingBox();
      assert(brand.x + brand.width < next.x, 'Header overlap at ' + width + ' px');
      for (let [tab, marker] of [
        ['overview', '#primerPlot .trace'],
        ['loops', '#plot path'],
        ['pfm', '#stats dd'],
        ['database', '#results td'],
        ['database/studies', '.studyrow'],
        ['database/archive', '#results td'],
        ['sources', '#contact'],
      ]) {
        await go(tab.includes('/') ? '.dbtabs a[href="#' + tab + '"]' : 'a[data-tab="' + tab + '"]');
        await page.waitForSelector(marker);
        assert.equal(await page.locator('#view .heading, #view h1').count(), tab === 'overview' ? 1 : 0);
        assert.equal(await page.locator('nav a[aria-current]').getAttribute('data-tab'), tab.split('/')[0]);
        let overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        data.push([width, tab, overflow]);
        assert(overflow <= 1, JSON.stringify(data));
        if (width === 390) await shot('mobile-' + tab.replace('/', '-'));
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
