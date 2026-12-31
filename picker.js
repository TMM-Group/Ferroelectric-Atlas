'use strict';

// Names, formulae and experiment conditions can be combined in any order.
function searchKey(value) {
  return String(value)
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/[–−—]/g, '-')
    .replace(/[\s·,()[\]_:×-]+/g, '');
}
function searchTerms(value) {
  // In a sequence such as HH 32, the frame is 0032. A bare 32
  // would also match the shared repository DOI on every frame.
  const query = value
    .normalize('NFKC')
    .replace(
      /\b(CC|DD|HH)(?:\s+series)?[\s-]*(\d{1,4})\b/gi,
      (_, series, n) => series + ' ' + n.padStart(4, '0'),
    );
  const tokens = query.trim().split(/\s+/).map(searchKey).filter(Boolean);
  return (text) => tokens.every((term) => text.includes(term));
}
function pickerEntries(select) {
  const data = select.id === 'scan' ? scansAll() : select.id === 'series' ? loopOptions() : [];
  const byId = new Map(data.map((r) => [r.id, r]));
  return Array.from(select.options, (opt, index) => {
    const r = byId.get(opt.value);
    const detail = r ? [r.conditions, r.source].filter(Boolean).join(' · ') : '';
    const meta = r
      ? [
          r.material,
          r.formula,
          r.id,
          r.source,
          r.conditions,
          r.method,
          r.doi,
          r.year,
          r.quality,
          r.channel,
          r.loopType,
          r.citation,
          r.formula === 'Hf0.5Zr0.5O2' ? 'HZO hafnia' : '',
        ]
      : [];
    const key = [opt.text, ...meta].filter(Boolean).map(searchKey).join(' ');
    return { label: opt.text, detail, key, index };
  });
}
const pickerHints = {
  scan: 'Search material, series or channel',
  series: 'Search material, conditions or source',
  material: 'Search materials',
  kind: 'Search techniques',
  source: 'Search sources',
  sheet: 'Search worksheets',
  mx: 'Search field columns',
  my: 'Search polarization columns',
  vectorSite: 'Search grid coordinates',
};

class AtlasSelect extends HTMLElement {
  connectedCallback() {
    const sel = $('select', this);
    if (!sel || sel.options.length < 9 || this.trigger) return;
    // Keep the select as the single source of truth for mapping, change events
    // and display of the committed value. Search never changes its options.
    sel.tabIndex = -1;
    sel.setAttribute('aria-hidden', 'true');
    this.select = sel;
    const btn = (this.trigger = document.createElement('button'));
    btn.type = 'button';
    btn.className = 'pick-trigger';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = icon('Search', 16);
    this.prepend(btn);
    const sync = () => {
      const name = sel.getAttribute('aria-label');
      btn.setAttribute('aria-label', name + ', ' + (sel.selectedOptions[0]?.text || ''));
      btn.title = pickerHints[sel.id] || 'Search options';
    };
    sync();
    sel.addEventListener('change', sync);
    btn.onclick = () => (this.dismiss ? this.dismiss(true) : this.open(''));
    btn.onkeydown = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || (e.key.length === 1 && e.key !== ' ')) {
        e.preventDefault();
        this.open(e.key.length === 1 ? e.key : '');
      }
    };
  }
  disconnectedCallback() {
    this.dismiss?.(false);
  }
  open(initial) {
    if (this.dismiss) return;
    const sel = this.select,
      btn = this.trigger,
      entries = pickerEntries(sel),
      host = sel.closest('dialog') || document.body;
    const label = sel.getAttribute('aria-label');
    const listId = sel.id + '-choices';
    const pop = document.createElement('div');
    pop.className = 'picker';
    pop.innerHTML = `<div class="pick-search">${icon('Search', 18)}
      <input type="search" role="combobox" aria-label="Search ${esc(label)}" aria-expanded="true" aria-autocomplete="list" aria-controls="${listId}" autocomplete="off" spellcheck="false" placeholder="${esc(btn.title)}">
      <span role="status" class="pick-count"></span></div>
      <div class="pick-list" id="${listId}" role="listbox" aria-label="${esc(label)}"></div>`;
    host.append(pop);
    const input = $('input', pop),
      list = $('.pick-list', pop),
      count = $('.pick-count', pop);
    let hits = [],
      active = -1;
    const listeners = new AbortController(),
      signal = listeners.signal;
    this.dismiss = (restore) => {
      listeners.abort();
      this.dismiss = null;
      btn.setAttribute('aria-expanded', 'false');
      btn.removeAttribute('aria-controls');
      pop.remove();
      if (restore && btn.isConnected) btn.focus({ preventScroll: true });
    };
    const close = this.dismiss;
    btn.setAttribute('aria-expanded', 'true');
    btn.setAttribute('aria-controls', listId);
    function place() {
      const rect = btn.getBoundingClientRect(),
        vp = window.visualViewport;
      const left = vp?.offsetLeft || 0,
        top = vp?.offsetTop || 0;
      const width = vp?.width || document.documentElement.clientWidth,
        height = vp?.height || innerHeight;
      const room = top + height - rect.bottom - 16,
        above = rect.top - top - 16;
      const w = Math.min(width - 20, Math.max(rect.width, entries[0]?.detail ? 430 : 315));
      const aboveTrigger = room < 270 && above > room;
      const compact = Math.max(above, room) < 215 || width < 560;
      const h = Math.min(415, compact ? height - 22 : aboveTrigger ? above : room);
      const x = Math.max(left + 10, Math.min(rect.left, left + width - w - 10));
      const y = compact ? top + 10 : aboveTrigger ? rect.top - h - 6 : rect.bottom + 6;
      Object.assign(pop.style, { width: w + 'px', left: x + 'px', top: y + 'px', maxHeight: h + 'px' });
      if (aboveTrigger && !compact) pop.style.top = rect.top - pop.offsetHeight - 6 + 'px';
    }
    function focusRow(i) {
      list.children[active]?.classList.remove('is-active');
      active = i;
      const node = list.children[i];
      if (!node || i < 0) {
        input.removeAttribute('aria-activedescendant');
        return;
      }
      node.classList.add('is-active');
      input.setAttribute('aria-activedescendant', node.id);
      const gap = node.getBoundingClientRect().top - list.getBoundingClientRect().top;
      if (gap < 0) list.scrollTop += gap;
      else if (gap + node.offsetHeight > list.clientHeight)
        list.scrollTop += gap + node.offsetHeight - list.clientHeight;
    }
    function refresh() {
      const q = input.value.trim(),
        matches = searchTerms(sel.id === 'vectorSite' ? searchKey(q) : q);
      hits = q ? entries.filter((row) => matches(row.key)) : entries;
      const current = hits.findIndex((r) => r.index === sel.selectedIndex);
      count.textContent = hits.length + ' / ' + entries.length;
      list.innerHTML =
        hits
          .map(
            ({ label, detail, index }, i) =>
              `<div id="${listId}-${index}" role="option" data-pos="${i}" aria-selected="${index === sel.selectedIndex}">
        <div>${esc(label)}${detail ? `<small>${esc(detail)}</small>` : ''}</div>${index === sel.selectedIndex ? icon('Check', 18) : ''}</div>`,
          )
          .join('') || '<p class="pick-none">No matches. Try a shorter search.</p>';
      list.scrollTop = 0;
      place();
      focusRow(!hits.length ? -1 : q ? 0 : Math.max(0, current));
    }
    function choose(i) {
      const row = hits[i];
      if (!row) return;
      close(true);
      if (row.index === sel.selectedIndex) return;
      sel.selectedIndex = row.index;
      sel.dispatchEvent(new Event('input', { bubbles: true }));
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    input.oninput = refresh;
    input.onkeydown = (e) => {
      if (e.isComposing) return;
      if (e.key === 'Tab') {
        close(true);
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Escape', 'Enter'].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') return close(true);
      if (e.key === 'Enter') return choose(active);
      const step = e.key.startsWith('Page') ? 6 : 1;
      focusRow(Math.min(hits.length - 1, Math.max(0, active + (e.key.endsWith('Down') ? step : -step))));
    };
    list.onmousedown = (e) => e.preventDefault();
    list.onclick = (e) => {
      const row = e.target.closest('[role=option]');
      if (row) choose(+row.dataset.pos);
    };
    const outside = (e) => {
      if (!pop.contains(e.target) && !btn.contains(e.target)) close(false);
    };
    document.addEventListener('pointerdown', outside, { capture: true, signal });
    document.addEventListener('focusin', outside, { signal });
    host.addEventListener('close', () => close(false), { signal });
    window.addEventListener('resize', place, { signal });
    window.visualViewport?.addEventListener('resize', place, { signal });
    window.visualViewport?.addEventListener('scroll', place, { signal });
    document.addEventListener(
      'scroll',
      (e) => {
        if (!pop.contains(e.target)) place();
      },
      { capture: true, signal },
    );
    input.value = initial;
    refresh();
    input.focus({ preventScroll: true });
  }
}
customElements.define('atlas-select', AtlasSelect);
