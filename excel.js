/* Ferroelectric Atlas · local XLSX to TSV adapter. Load vendor/fflate.js first. */
(function (root) {
  'use strict';
  const MB = 1024 * 1024;
  const maxRows = 100000,
    maxCols = 128;
  const fileLimit = 'Workbook exceeds local limits. Export one measurement as a CSV.';
  const dimensionLimit = 'Sheet is too large. Export up to 100,000 rows and 128 columns as CSV.';
  const invalid = 'Unable to read this workbook. Use an unencrypted .xlsx or CSV file.';
  const decoder = new TextDecoder('utf-8', { fatal: true });

  function xml(bytes, expected) {
    if (!bytes) throw new Error(invalid);
    const s = decoder.decode(bytes);
    if (/<!DOCTYPE|<!ENTITY/i.test(s)) throw new Error(invalid);
    const doc = new DOMParser().parseFromString(s, 'application/xml');
    if (doc.documentElement.localName !== expected || doc.getElementsByTagNameNS('*', 'parsererror').length)
      throw new Error(invalid);
    return doc;
  }
  const byTag = (node, tag) => node.getElementsByTagNameNS('*', tag);

  function rich(node) {
    if (!node) return '';
    let s = '';
    for (const elem of node.children) {
      if (elem.localName === 't') s += elem.textContent;
      else if (elem.localName === 'r') s += byTag(elem, 't')[0]?.textContent || '';
    }
    return s;
  }

  function value(cell, strings) {
    const type = cell.getAttribute('t');
    if (type === 'b' || type === 'e' || type === 'd') return '';
    if (type === 'inlineStr') return rich(byTag(cell, 'is')[0]);
    // Only a saved result can be read. No formula is evaluated.
    const v = byTag(cell, 'v')[0]?.textContent?.trim() || '';
    if (type === 's') {
      if (v === '') return '';
      if (!/^\d+$/.test(v) || strings[+v] === undefined) throw new Error(invalid);
      return strings[+v];
    }
    return v;
  }

  function colIndex(ref, fallback) {
    if (!ref) return fallback;
    const m = /^([A-Z]+)(\d+)$/.exec(ref.toUpperCase());
    if (!m) throw new Error(invalid);
    if (m[1].length > 3 || +m[2] > maxRows) throw new Error(dimensionLimit);
    let n = 0;
    for (const ch of m[1]) n = n * 26 + ch.charCodeAt(0) - 64;
    return n - 1;
  }

  function toTSV(doc, strings, budget) {
    const body = byTag(doc, 'sheetData')[0];
    if (!body) return '';
    const rows = [];
    let width = 0,
      header = null,
      rowCount = 0;
    for (const row of body.children) {
      if (row.localName !== 'row') continue;
      if (++rowCount > maxRows || +row.getAttribute('r') > maxRows) throw new Error(dimensionLimit);
      const cells = [];
      let col = 0,
        numeric = 0,
        filled = 0;
      for (const c of row.children) {
        if (c.localName !== 'c') continue;
        if (++budget.cells > 350000) throw new Error(fileLimit);
        const j = colIndex(c.getAttribute('r'), col);
        if (j >= maxCols) throw new Error(dimensionLimit);
        col = j + 1;
        const raw = value(c, strings);
        if (!raw) continue;
        budget.chars += raw.length;
        if (budget.chars > 20 * MB) throw new Error(fileLimit);
        const text = raw
          .replace(/[\t\n\r]+/g, ' ')
          .replace(/"/g, '″')
          .trim();
        if (!text) continue;
        cells[j] = text;
        filled++;
        if (Number.isFinite(Number(text.replace('−', '-').replace(',', '.')))) numeric++;
      }
      if (numeric < 2 && !rows.length) {
        if (filled >= 2 && numeric === 0) header = cells;
        continue;
      }
      if (!numeric) continue;
      width = Math.max(width, cells.length);
      rows.push(cells);
    }
    if (!rows.length) return '';
    if (header) rows.unshift(header);
    budget.area += rows.length * width;
    if (budget.area > 1200000) throw new Error(fileLimit);
    // Preserve leading and interior empty cells. Normalizing row width is
    // important when the final polarization column contains a missing value.
    return rows
      .map((row) => {
        row.length = width;
        return row.join('\t');
      })
      .join('\n');
  }

  function read(buffer) {
    if (!root.fflate?.unzipSync) throw new Error('The local XLSX reader is unavailable. Try a CSV file.');
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    if (bytes.length > 12 * MB) throw new Error(fileLimit);
    if (bytes.length < 22 || bytes[0] !== 80 || bytes[1] !== 75) throw new Error(invalid);
    let files,
      entries = 0,
      total = 0;
    try {
      files = root.fflate.unzipSync(bytes, {
        filter: (entry) => {
          if (++entries > 1000) throw new Error(fileLimit);
          if (
            !/^xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(
              entry.name,
            )
          )
            return false;
          const size = Math.max(entry.size, entry.originalSize);
          if (!Number.isSafeInteger(size) || size < 0 || size > 12 * MB || (total += size) > 24 * MB)
            throw new Error(fileLimit);
          return true;
        },
      });
    } catch (err) {
      throw new Error(err.message === fileLimit ? fileLimit : invalid);
    }
    const book = xml(files['xl/workbook.xml'], 'workbook');
    const rels = xml(files['xl/_rels/workbook.xml.rels'], 'Relationships');
    const targets = new Map();
    for (const r of byTag(rels, 'Relationship')) {
      if (r.getAttribute('TargetMode') === 'External') continue;
      const target = (r.getAttribute('Target') || '').replace(/^\.?\//, '').replace(/^xl\//, '');
      if (/^worksheets\/[^/]+\.xml$/.test(target)) targets.set(r.getAttribute('Id'), 'xl/' + target);
    }
    const strings = [];
    if (files['xl/sharedStrings.xml']) {
      const sst = xml(files['xl/sharedStrings.xml'], 'sst');
      for (const node of byTag(sst, 'si')) {
        if (strings.length >= 200000) throw new Error(fileLimit);
        strings.push(rich(node));
      }
    }
    const sheets = [],
      budget = { area: 0, cells: 0, chars: 0 };
    const list = byTag(book, 'sheet');
    if (list.length > 64) throw new Error(fileLimit);
    for (const sheet of list) {
      const id = Array.from(sheet.attributes).find((a) => a.localName === 'id')?.value;
      const path = targets.get(id);
      if (!path) continue;
      const name = sheet.getAttribute('name') || 'Sheet ' + (sheets.length + 1);
      const text = toTSV(xml(files[path], 'worksheet'), strings, budget);
      if (text) sheets.push({ name, text });
    }
    if (!sheets.length)
      throw new Error('No sheets with two numeric columns found. Check for missing formula results.');
    return sheets;
  }

  root.AtlasExcel = Object.freeze({ read });
})(globalThis);
