/* Regenerate docs/overview.svg from the two published PZT examples used in README.
   Run with Playwright and CHROME_BIN. Only local Atlas assets are served. */
const { chromium } = require('playwright');
const { readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const origin = 'https://atlas.test/';
const icons = {
  database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 4 18 4 18 0V5M3 12c0 4 18 4 18 0"/>',
  import: '<path d="M3 15v5h18v-5M12 16V3M6 9l6-6 6 6"/>',
  save: '<path d="M3 15v5h18v-5M12 3v13m-6-6 6 6 6-6"/>',
  book: '<path d="M12 6c-3-2-7-2-10-1v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14"/>',
};
const icon = (k, x, y) =>
  `<g transform="translate(${x} ${y}) scale(1.34)" stroke="#163ef3" stroke-width="1.9" fill="none" stroke-linecap="round" stroke-linejoin="round">${icons[k]}</g>`;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined });
  try {
    const page = await browser.newPage();
    await page.route('**/*', (r) => {
      const u = new URL(r.request().url());
      if (u.origin + '/' !== origin) return r.abort();
      return r.fulfill({ path: path.join(root, u.pathname === '/' ? 'index.html' : u.pathname) });
    });
    await page.goto(origin + '#loops/sd-23473-103721');
    await page.waitForSelector('#plot path');
    const paths = await page.evaluate(() => {
      const [l, h, b, t] = bounds(chosen.points),
        mx = Math.max(-l, h),
        my = Math.max(-b, t);
      return loopLines(chosen).map((l) => ({
        d: svgPath(
          l.points,
          (x) => 82 + (69 * x) / mx,
          (y) => 79 - (60 * y) / my,
        ),
        asc: l.color === blue,
      }));
    });
    await page.goto(origin + '#pfm/mixed-phase');
    await page.waitForSelector('#stats dd');
    const image = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = c.height = 270;
      const ctx = c.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(document.querySelector('#pfmmap'), 0, 0, 270, 270);
      return c.toDataURL('image/png');
    });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1320" height="494" viewBox="0 0 1320 494" role="img" aria-labelledby="title desc">
<title id="title">Ferroelectric Atlas · website overview</title>
<desc id="desc">Browse experimental records or import local measurements. Compare hysteresis in the P–E Loop Analyzer and segment domains in PFM Studio. Export results and cite original sources. PZT curve by Bochenek and Niemiec via NIMS Starrydata, DOI 10.1007/s00339-018-2203-3. Vertical PZT phase map from Agar et al., DOI 10.5281/zenodo.1482091. Curve rescaled and map colorized with estimated boundaries. Both adapted under CC BY 4.0, https://creativecommons.org/licenses/by/4.0/.</desc>
<defs>
 <style>
 text{font-family:Inter,"Segoe UI",Arial,sans-serif;fill:#53627a;font-size:23px}
 .title{font-weight:700;fill:#0c1429;font-size:26.5px;letter-spacing:-.75px}
 .key{font-weight:600;fill:#163ef3;font-size:21px}
 .card{fill:#fff;stroke:#cbd5e6;stroke-width:1.8}
 .flow{stroke:#5473ee;fill:none;stroke-width:3.2;stroke-linecap:round;stroke-linejoin:round}
 </style>
 <clipPath id="square"><rect width="148" height="148" rx="12"/></clipPath>
</defs>
<rect width="1320" height="494" rx="25" fill="#f6f8fc"/>
<g class="flow">
 <path d="M352 247h37M389 247V145q0-18 18-18h20m-10-10 10 10-10 10M389 247v102q0 18 18 18h20m-10-10 10 10-10 10"/>
 <path d="M889 127h20q18 0 18 18v102h32m-10-10 10 10-10 10M889 367h20q18 0 18-18V247"/>
</g>
<g fill="#163ef3"><circle cx="389" cy="247" r="5.5"/><circle cx="927" cy="247" r="5.5"/></g>
<rect class="card" x="24" y="56" width="328" height="382" rx="19"/>
${icon('database', 51, 89)}
<text x="97" y="115" class="title">Database</text>
<text x="52" y="165">Experimental records</text>
<text x="52" y="204">Digitized archive</text>
<text x="52" y="243">Study index</text>
<path d="M52 278H324" stroke="#d8e0ed" stroke-width="2"/>
${icon('import', 51, 309)}
<text x="97" y="335" class="title">Local import</text>
<text x="52" y="388">Tables and images</text>
<rect class="card" x="437" y="24" width="450" height="206" rx="19"/>
<g transform="translate(457 48)">
 <rect width="160" height="158" fill="#f6f8fc" rx="12"/>
 <path stroke="#b1bdd1" stroke-width="1.9" d="M6 79H154M82 5V153"/>
 ${paths.map((l) => `<path d="${l.d}" fill="none" stroke="${l.asc ? '#163ef3' : '#101a34'}" stroke-width="4.2" stroke-linejoin="round" stroke-linecap="round"/>`).join('')}
</g>
<text class="title" x="635" y="82">P–E Loop Analyzer</text>
<text x="635" y="128">Compare loops</text>
<text x="635" y="163">Extract parameters</text>
<text class="key" x="635" y="199">P<tspan baseline-shift="sub" font-size="15">r</tspan> · E<tspan baseline-shift="sub" font-size="15">c</tspan> · Energy loss</text>
<rect class="card" x="437" y="264" width="450" height="206" rx="19"/>
<g transform="translate(463 293)" clip-path="url(#square)"><image xlink:href="${image}" width="148" height="148"/></g>
<text class="title" x="635" y="319">PFM Studio</text>
<text x="635" y="365">Segment domains</text>
<text x="635" y="400">Inspect local spectra</text>
<text class="key" x="635" y="436">Phase · Amplitude</text>
<rect class="card" x="969" y="56" width="327" height="382" rx="19"/>
${icon('save', 995, 89)}
<text x="1041" y="115" class="title">Export results</text>
<text x="996" y="169">CSV · JSON · ZIP</text>
<text x="996" y="210">SVG · PNG</text>
<path d="M996 247H1269" stroke="#d8e0ed" stroke-width="2"/>
${icon('book', 995, 282)}
<text x="1041" y="308" class="title">Sources &amp; Credits</text>
<text x="996" y="357">DOIs and licenses</text>
<text x="996" y="397">BibTeX references</text>
</svg>\n`;
    writeFileSync(path.join(root, 'docs/overview.svg'), svg);
    if (process.env.SHOT_DIR) {
      await page.setViewportSize({ width: 1320, height: 494 });
      await page.setContent('<style>body{margin:0}</style>' + svg);
      await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'overview.png') });
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
