// Run with node --test tests/excel.test.cjs. The browser supplies DOMParser.
const { test } = require('node:test');
const { spawn } = require('node:child_process');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { existsSync, readFileSync } = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const browser =
  process.env.CHROME_BIN ||
  [
    '/usr/lib/chromium/chromium',
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(existsSync);
const root = path.join(__dirname, '..');
function source(file) {
  const loc = [file, 'dist/' + file, 'atlas/dist/' + file].map((p) => path.join(root, p)).find(existsSync);
  if (!loc) throw new Error('Could not locate ' + file);
  return readFileSync(loc, 'utf8');
}

function exercise() {
  const workbook =
    '<workbook xmlns:r="urn:rel"><sheets>' +
    '<sheet name="Field sweep" r:id="rId2"/><sheet name="Notes" r:id="rId3"/>' +
    '<sheet name="Repeat &amp; bias" r:id="rId1"/></sheets></workbook>';
  const rels =
    '<Relationships><Relationship Id="rId2" Target="worksheets/sheet2.xml"/>' +
    '<Relationship Id="rId1" Target="/xl/worksheets/sheet1.xml"/>' +
    '<Relationship Id="rId3" Target="worksheets/notes.xml"/></Relationships>';
  const table = (rows) => '<worksheet xmlns="urn:sheet"><sheetData>' + rows + '</sheetData></worksheet>';
  const shared =
    '<sst><si><t>Time</t></si><si><r><t>Electric </t></r><r><t>Field</t></r></si>' +
    '<si><t>Polarization (µC/cm²)</t></si></sst>';
  const sheet = table(
    '<row><c t="inlineStr"><is><t>Instrument XYZ</t></is></c></row>' +
      '<row><c r="A2" t="s"><v>0</v></c><c r="B2" t="s"><v>1</v></c><c r="D2" t="s"><v>2</v></c></row>' +
      '<row><c r="A3"><v>0</v></c><c r="B3"><v>-10</v></c><c r="D3"><v>-2</v></c></row>' +
      '<row><c r="A4"><v>1</v></c><c r="B4"><v>10</v></c><c r="D4"><f>1+1</f><v>2</v></c></row>',
  );
  const sheet1 = table(
    '<row><c t="inlineStr"><is><t>E</t></is></c><c t="inlineStr"><is><t>P</t></is></c></row>' +
      '<row><c><v>2</v></c><c><v>4</v></c></row><row><c><v>3</v></c><c><v>5</v></c></row>',
  );
  const make = (xml = sheet, extra = {}) => {
    const strings = {
      'xl/workbook.xml': workbook,
      'xl/_rels/workbook.xml.rels': rels,
      'xl/sharedStrings.xml': shared,
      'xl/worksheets/sheet1.xml': sheet1,
      'xl/worksheets/sheet2.xml': xml,
      'xl/worksheets/notes.xml': table('<row><c t="inlineStr"><is><t>No measurements</t></is></c></row>'),
    };
    const archive = Object.fromEntries(Object.entries(strings).map(([k, v]) => [k, fflate.strToU8(v)]));
    return fflate.zipSync({ ...archive, ...extra }).buffer;
  };
  const sheets = AtlasExcel.read(make());
  const parsed = AtlasCore.parseTable(sheets[0].text);
  const fails = (fn) => {
    try {
      fn();
      return false;
    } catch {
      return true;
    }
  };
  return {
    sheets,
    parsed,
    tooWide: fails(() => AtlasExcel.read(make(table('<row><c r="XFD1"><v>2</v></c></row>')))),
    oversize: fails(() =>
      AtlasExcel.read(make(sheet, { 'xl/worksheets/large.xml': new Uint8Array(26 * 1024 * 1024) })),
    ),
    illFormed: fails(() => AtlasExcel.read(make('<worksheet>'))),
    invalidZip: fails(() => AtlasExcel.read(new Uint8Array(20).buffer)),
  };
}
test(
  'XLSX in Chromium · sheet order, strings, formulas, sparse columns and limits',
  { skip: !browser && 'Set CHROME_BIN to run this browser test' },
  async (t) => {
    const scripts = ['vendor/fflate.js', 'core.js', 'excel.js'].map(source).join('\n;\n');
    const html =
      '<!DOCTYPE html><body><script>' +
      scripts +
      '\nlet out; try {out=(' +
      exercise.toString() +
      ')()}catch(e){out={error:String(e)}}' +
      '\nfetch("/result",{method:"POST",body:JSON.stringify(out)})<\/script>';
    const server = createServer();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => {
      server.close();
      server.closeAllConnections();
    });
    const args = [
      '--headless',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      'http://127.0.0.1:' + server.address().port + '/',
    ];
    if (process.getuid?.() === 0 || process.env.NO_CHROME_SANDBOX) args.unshift('--no-sandbox');
    const result = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Chromium did not return a result')), 15000);
      t.after(() => clearTimeout(timer));
      server.on('request', (req, res) => {
        if (req.url === '/') {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          return res.end(html);
        }
        if (req.url === '/result' && req.method === 'POST') {
          let body = '';
          req.setEncoding('utf8');
          req.on('data', (c) => (body += c));
          return req.on('end', () => {
            res.end();
            try {
              resolve(JSON.parse(body));
            } catch (e) {
              reject(e);
            }
          });
        }
        res.writeHead(404).end();
      });
      const child = spawn(browser, args, { stdio: 'ignore' });
      t.after(() => child.kill());
      child.once('error', reject);
      child.once('exit', (code) => reject(new Error('Chromium exited with code ' + code)));
    });
    assert.equal(result.error, undefined);
    assert.deepEqual(
      result.sheets.map((s) => s.name),
      ['Field sweep', 'Repeat & bias'],
    );
    assert.ok(!result.sheets[0].text.includes('Instrument XYZ'));
    assert.equal(result.parsed.xIndex, 1);
    assert.equal(result.parsed.yIndex, 3);
    assert.deepEqual(result.parsed.rows, [
      [0, -10, null, -2],
      [1, 10, null, 2],
    ]);
    assert.equal(result.sheets[1].text, 'E\tP\n2\t4\n3\t5');
    for (const key of ['tooWide', 'oversize', 'illFormed', 'invalidZip'])
      assert.equal(result[key], true, key);
  },
);
