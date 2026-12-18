// Result view: a virtualised table (desktop / tablet, or the "表で見る" mode on phones)
// and a virtualised one-move-per-row list (phones).
// - Page mode: the table is as wide as the page; the window scrolls and the header sticks under the toolbar.
// - Scroll mode: when the columns are wider than the page (e.g. 全項目) only the table scrolls, in both directions.
import { FIELD } from '../fields.js';
import { el, clear, renderCell, charName, Selection, headLabel, isPhone, App } from './common.js';
import { WIDTH, NUMERIC } from './columns.js';

const GROUP_H = { table: 34, list: 36 };
const ROW_H = { table: 44, list: 60 };

export function toRows(groups) {
  if (groups.length === 1 && groups[0].key === null) return groups[0].moves;
  const out = [];
  for (const g of groups) {
    out.push({ g: g.label, count: g.moves.length });
    out.push(...g.moves);
  }
  return out;
}

export function createResultView({ onOpen, onSort, selectable = true, showChar = true, label = '検索結果' }) {
  const root = el('div', { class: 'rview' });
  let st = { rows: [], cols: [], sorts: [], qcols: [], rank: false, mode: 'table', empty: null, stats: [] };
  let offs = [0]; // offs[i] = top of item i
  let rowH = { ...ROW_H };
  let range = [-1, -1];
  let scrollMode = false;
  let tw, table, colgroup, thead, tbody, list, hint;
  let selecting = false;

  const isGroup = (it) => it.g !== undefined;

  function computeOffsets() {
    offs = new Array(st.rows.length + 1);
    offs[0] = 0;
    const gh = GROUP_H[st.mode], rh = rowH[st.mode];
    for (let i = 0; i < st.rows.length; i++) offs[i + 1] = offs[i] + (isGroup(st.rows[i]) ? gh : rh);
  }
  function indexAt(y) {
    let lo = 0, hi = st.rows.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (offs[mid + 1] <= y) lo = mid + 1; else hi = mid; }
    return lo;
  }

  // ---------- layout ----------
  function stickyWidths() {
    const phone = isPhone();
    return { sel: selectable ? 40 : 0, rank: st.rank ? 44 : 0, ch: showChar ? (phone ? 64 : 88) : 0, name: phone ? 132 : 210 };
  }

  function build() {
    clear(root);
    range = [-1, -1];
    if (!st.rows.length) {
      root.append(st.empty || el('div', { class: 'empty' }, el('strong', {}, '該当する技はありません')));
      return;
    }
    if (st.mode === 'list') return buildList();
    const sw = stickyWidths();
    const avail = root.clientWidth || (document.documentElement.clientWidth - 40) || 1200;
    const fixed = sw.sel + sw.rank + sw.ch + sw.name;
    const dataW = st.cols.reduce((s, k) => s + (WIDTH[k] || 70), 0);
    scrollMode = fixed + dataW > avail + 1;
    tw = el('div', { class: 'tw' + (scrollMode ? ' scroll' : ''), role: 'region', 'aria-label': label, tabindex: scrollMode ? '0' : null });
    table = el('table', { class: 'grid', 'aria-rowcount': String(st.rows.length + 1) });
    colgroup = el('colgroup');
    thead = el('thead');
    tbody = el('tbody');
    table.append(colgroup, thead, tbody);
    tw.append(table);
    // Column widths. In page mode the notes column (or the name column) takes the remaining width.
    const flex = !scrollMode ? (st.cols.includes('notes') ? 'notes' : 'name') : null;
    const widths = { sel: sw.sel, rank: sw.rank, ch: sw.ch, name: sw.name };
    for (const k of st.cols) widths[k] = WIDTH[k] || 70;
    if (flex) {
      // Spare width goes first to the character and move names (so they don't wrap), then to the flexible column.
      let spare = avail - (fixed + dataW) - 2;
      if (flex === 'notes' && spare > 0) {
        if (sw.ch) { const g = Math.min(spare, 116 - widths.ch); if (g > 0) { widths.ch += g; spare -= g; } }
        const g = Math.min(spare, 320 - widths.name); if (g > 0) { widths.name += g; spare -= g; }
      }
      widths[flex] = Math.max(widths[flex], widths[flex] + spare);
    }
    const lead = [];
    if (sw.sel) lead.push('sel');
    if (sw.rank) lead.push('rank');
    if (sw.ch) lead.push('ch');
    lead.push('name');
    for (const k of [...lead, ...st.cols]) colgroup.append(el('col', { style: { width: widths[k] + 'px' } }));
    if (scrollMode) table.style.width = [...lead, ...st.cols].reduce((s, k) => s + widths[k], 0) + 'px';
    // Sticky left offsets
    let left = 0;
    const lefts = {};
    for (const k of lead) { lefts[k] = left; left += widths[k]; }
    st._lead = lead; st._lefts = lefts;
    // Header
    const tr = el('tr');
    for (const k of lead) {
      const th = el('th', { class: `sk c-${k}${k === 'name' ? ' edge' : ''}`, style: { left: lefts[k] + 'px' }, scope: 'col' });
      if (k === 'sel') th.append(el('span', { class: 'sr' }, '比較に追加'), el('span', { 'aria-hidden': 'true' }, '✓'));
      else if (k === 'rank') th.append(el('span', { title: '並べ替えた順位' }, '順位'));
      else th.append(headButton(k));
      tr.append(th);
    }
    for (const k of st.cols) {
      const th = el('th', { scope: 'col', class: (NUMERIC.has(k) ? 'r' : '') + (st.qcols.includes(k) ? ' qcol' : '') }, headButton(k));
      tr.append(th);
    }
    thead.append(tr);
    for (const th of thead.querySelectorAll('th')) {
      const k = th.querySelector('[data-k]')?.dataset.k;
      const si = st.sorts.findIndex((s) => s.field === k);
      if (si >= 0) { th.classList.add('sorted'); th.setAttribute('aria-sort', st.sorts[si].dir === 'desc' ? 'descending' : 'ascending'); }
    }
    hint = el('div', { class: 'scrollhint', hidden: !scrollMode }, `横にスクロールできます（${st.cols.length + 2}列）。キャラ名・技名は固定されています。`);
    root.append(hint, tw);
    if (scrollMode) {
      const top = tw.getBoundingClientRect().top + window.scrollY;
      const vh = window.innerHeight || 800;
      const navH = isPhone() ? 58 : 0;
      tw.style.height = Math.max(360, Math.min(vh - 48 - navH - 64, offs[offs.length - 1] + 44)) + 'px';
      void top;
      tw.addEventListener('scroll', () => renderBody(), { passive: true });
    }
    renderBody(true);
  }

  function headButton(k) {
    const si = st.sorts.findIndex((s) => s.field === k);
    const s = si >= 0 ? st.sorts[si] : null;
    const arrow = s ? (s.dir === 'desc' ? '▼' : '▲') + (st.sorts.length > 1 ? String(si + 1) : '') : '';
    const unit = ['startup', 'hit', 'guard', 'total', 'act_first', 'act_last', 'landing', 'inv_first', 'inv_last'].includes(k) ? 'F' : '';
    const b = el('button', { type: 'button', class: 'hb', dataset: { k },
      title: `${FIELD[k].label}${s ? (s.dir === 'desc' ? '（大きい順）' : '（小さい順）') : ''}。クリックで並べ替え／Shift+クリックで並べ替え条件を追加`,
      'aria-label': `${FIELD[k].label}で並べ替え${s ? `（現在${s.dir === 'desc' ? '大きい順' : '小さい順'}${st.sorts.length > 1 ? `、優先${si + 1}` : ''}）` : ''}` },
      headLabel(k), unit ? el('span', { class: 'u' }, unit) : null, arrow ? el('span', { class: 'arrow', 'aria-hidden': 'true' }, arrow) : null);
    b.addEventListener('click', (e) => onSort && onSort(k, e.shiftKey));
    return b;
  }

  function rowEl(i) {
    const it = st.rows[i];
    const span = String(st._lead.length + st.cols.length);
    if (isGroup(it)) {
      return el('tr', { class: 'grp' }, el('td', { colspan: span }, el('span', { class: 'sk', style: { left: '8px' } }, `${it.g}（${it.count}件）`)));
    }
    const m = it;
    const sel = selectable && Selection.has(m.id);
    // The whole row opens the detail (the name stays the keyboard / screen-reader target).
    const tr = el('tr', { class: sel ? 'selrow' : '', 'aria-rowindex': String(i + 2), dataset: { open: m.id } });
    for (const k of st._lead) {
      const td = el('td', { class: `sk c-${k}${k === 'name' ? ' edge' : ''}`, style: { left: st._lefts[k] + 'px' } });
      if (k === 'sel') td.append(el('label', { title: '比較に追加' }, el('input', { type: 'checkbox', checked: sel, dataset: { id: m.id }, 'aria-label': `${charName(m.ch)} ${m.name}を比較に追加` })));
      else if (k === 'rank') td.append(String(st._ranks.get(m)));
      else if (k === 'ch') td.append(charName(m.ch));
      else td.append(el('button', { type: 'button', class: 'mv', dataset: { open: m.id }, title: `${m.name}（詳細を開く）` }, m.name));
      tr.append(td);
    }
    for (const k of st.cols) {
      tr.append(el('td', { class: `c-${k}${NUMERIC.has(k) ? ' r' : ''}${st.qcols.includes(k) ? ' qcol' : ''}` }, renderCell(k, m)));
    }
    return tr;
  }

  function visibleRange() {
    const n = st.rows.length;
    let y0, vh;
    if (scrollMode && st.mode === 'table') {
      y0 = tw.scrollTop - 44; vh = tw.clientHeight || 600;
    } else {
      const host = st.mode === 'table' ? tbody : list;
      const top = host.getBoundingClientRect().top;
      y0 = -top; vh = window.innerHeight || 800;
    }
    const pad = 12;
    const s = Math.max(0, indexAt(Math.max(0, y0)) - pad);
    const e = Math.min(n, indexAt(Math.max(0, y0 + vh)) + pad + 1);
    return [s, e];
  }

  function renderBody(force = false) {
    if (!root.isConnected && !force) return;
    if (st.mode === 'list') return renderList(force);
    const [s, e] = visibleRange();
    if (!force && s === range[0] && e === range[1]) return;
    range = [s, e];
    clear(tbody);
    const span = String(st._lead.length + st.cols.length);
    if (s > 0) tbody.append(el('tr', { class: 'spacer', 'aria-hidden': 'true' }, el('td', { colspan: span, style: { height: offs[s] + 'px' } })));
    for (let i = s; i < e; i++) tbody.append(rowEl(i));
    const rest = offs[st.rows.length] - offs[e];
    if (rest > 0) tbody.append(el('tr', { class: 'spacer', 'aria-hidden': 'true' }, el('td', { colspan: span, style: { height: rest + 'px' } })));
    // Use the row height the browser really gave so the spacer arithmetic stays exact.
    const sample = tbody.querySelector('tr:not(.spacer):not(.grp)');
    const h = sample ? sample.getBoundingClientRect().height : 0;
    if (h > 0 && Math.abs(h - rowH.table) > 0.5) { rowH.table = h; computeOffsets(); range = [-1, -1]; renderBody(true); }
  }

  // ---------- phone list ----------
  // One move per row: the name on the left, the key numbers in fixed columns on the right so they
  // line up from row to row. The column heads stick under the result bar and sort with one tap.
  function listStats() {
    const n = (window.innerWidth || 390) >= 390 ? 4 : 3;
    const base = (st.stats.length ? st.stats : ['startup', 'guard', 'hit', 'damage']).filter((k) => NUMERIC.has(k));
    const out = base.slice(0, n);
    // Searched or sorted numbers take the place of the standard ones they are not already among.
    const extra = st.qcols.filter((k) => NUMERIC.has(k) && !out.includes(k));
    for (const k of extra) {
      const i = [...out.keys()].reverse().find((j) => !st.qcols.includes(out[j]));
      if (i === undefined) break;
      out[i] = k;
    }
    return out;
  }

  function buildList() {
    const ks = listStats();
    st._lks = ks;
    const head = el('div', { class: 'lhead' + (selecting ? ' selecting' : '') },
      selecting ? el('span', { class: 'lsel' }, el('span', { class: 'sr' }, '選択'), '✓') : null,
      el('span', { class: 'lname' }, st.lcount ? [el('b', {}, st.lcount[0].toLocaleString()), st.lcount[2] || '件', el('small', {}, ` / ${st.lcount[1].toLocaleString()}`)] : (showChar ? 'キャラ・技名' : '技名')),
      ks.map((k) => {
        const si = st.sorts.findIndex((x) => x.field === k);
        const s = si >= 0 ? st.sorts[si] : null;
        const b = el('button', { type: 'button', class: 'lk' + (st.qcols.includes(k) ? ' q' : '') + (s ? ' sorted' : '') + (headLabel(k).length > 3 ? ' small' : ''), dataset: { k },
          'aria-label': `${FIELD[k].label}で並べ替え${s ? `（現在${s.dir === 'desc' ? '大きい順' : '小さい順'}）` : ''}` },
          headLabel(k), s ? el('span', { class: 'arrow', 'aria-hidden': 'true' }, s.dir === 'desc' ? '▼' : '▲') : null);
        b.addEventListener('click', () => onSort && onSort(k, false));
        return b;
      }));
    list = el('ul', { class: 'mlist v2' + (selecting ? ' selecting' : ''), 'aria-label': label });
    head.style.setProperty('--n', String(ks.length));
    list.style.setProperty('--n', String(ks.length));
    root.append(head, list);
    renderList(true);
  }

  function listItem(i) {
    const it = st.rows[i];
    if (isGroup(it)) return el('li', { class: 'grp' }, `${it.g}（${it.count}件）`);
    const m = it;
    const sel = selectable && Selection.has(m.id);
    const vals = st._lks.map((k) => {
      const c = renderCell(k, m);
      const long = (c.textContent || '').length > 4;
      return el('span', { class: 'lv' + (st.qcols.includes(k) ? ' q' : '') + (long ? ' long' : '') }, c);
    });
    const who = [st.rank ? `${st._ranks.get(m)}.` : '', showChar ? charName(m.ch) : ''].filter(Boolean).join(' ');
    const name = el('span', { class: 'lname' }, who ? el('span', { class: 'ch' }, who) : null, el('span', { class: 'nm' }, m.name));
    if (selecting) {
      return el('li', { class: sel ? 'selrow' : '' },
        el('label', { class: 'main' },
          el('span', { class: 'lsel' }, el('input', { type: 'checkbox', checked: sel, dataset: { id: m.id }, 'aria-label': `${charName(m.ch)} ${m.name}を比較に追加` })),
          name, vals));
    }
    return el('li', { class: sel ? 'selrow' : '' },
      el('button', { type: 'button', class: 'main', dataset: { open: m.id }, 'aria-label': `${charName(m.ch)} ${m.name}（詳細を開く）` }, name, vals));
  }

  function renderList(force) {
    const [s, e] = visibleRange();
    if (!force && s === range[0] && e === range[1]) return;
    range = [s, e];
    clear(list);
    if (s > 0) list.append(el('li', { class: 'spacer', 'aria-hidden': 'true', style: { height: offs[s] + 'px' } }));
    for (let i = s; i < e; i++) list.append(listItem(i));
    const rest = offs[st.rows.length] - offs[e];
    if (rest > 0) list.append(el('li', { class: 'spacer', 'aria-hidden': 'true', style: { height: rest + 'px' } }));
  }

  // ---------- events ----------
  root.addEventListener('click', (e) => {
    const cb = e.target.closest('input[type=checkbox][data-id]');
    if (cb) {
      Selection.toggle(cb.dataset.id);
      cb.closest('tr, li').classList.toggle('selrow', cb.checked);
      return;
    }
    if (e.target.closest('label, input, a')) return;
    const b = e.target.closest('[data-open]');
    if (b && onOpen) onOpen(b.dataset.open);
  });
  // Listeners remove themselves once the view has left the page.
  const gone = () => {
    if (root.isConnected) { root.dataset.seen = '1'; return false; }
    if (!root.dataset.seen) return false;
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onResize);
    return true;
  };
  const onScroll = () => { if (gone()) return; if (!scrollMode || st.mode === 'list') renderBody(); };
  let lastW = window.innerWidth;
  const onResize = () => {
    if (gone() || !root.isConnected) return;
    if (Math.abs(window.innerWidth - lastW) < 2) { renderBody(true); return; }
    lastW = window.innerWidth;
    if (api.onResize) api.onResize(); else build();
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);
  // The table's own width can change without a window resize (e.g. the detailed-condition panel opens beside it).
  let lastRootW = 0;
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      if (gone() || !root.isConnected) { ro.disconnect(); return; }
      const wNow = root.clientWidth;
      if (!lastRootW) { lastRootW = wNow; return; }
      if (Math.abs(wNow - lastRootW) < 8) return;
      lastRootW = wNow;
      // Rebuild on the next frame so the observer never sees a change it caused within the same frame.
      if (st.rows && st.rows.length) requestAnimationFrame(() => { if (!gone() && root.isConnected) build(); });
    });
    ro.observe(root);
  }

  const api = {
    root,
    get scrollMode() { return scrollMode; },
    update(next) {
      st = { ...st, ...next };
      st._ranks = new Map();
      let r = 0;
      for (const it of st.rows) if (!isGroup(it)) st._ranks.set(it, ++r);
      // Display order of the moves, for tests and the console (read-only).
      App.shown = [...st._ranks.keys()].map((m) => m.id);
      rowH = { ...ROW_H };
      computeOffsets();
      build();
    },
    refresh() { range = [-1, -1]; renderBody(true); },
    // Phones: tapping a row selects it for comparison instead of opening it.
    get selecting() { return selecting; },
    setSelecting(on) { selecting = !!on; build(); },
    onResize: null,
  };
  return api;
}
