// Result table with virtual scrolling, sticky header, sticky move column, multi-key sort and grouping.
import { FIELD } from '../fields.js';
import { el, clear, renderCell, charName, Selection } from './common.js';

const ROW_H = 30;
const WIDTH = {
  cmd: 150, active: 84, recovery: 76, combo_scaling: 150, notes: 340, attr: 72, cancel: 64, cat: 92, tag: 56,
  inv_type: 150, total: 58, ch: 90,
};
const DEFAULT_W = 60;

export function createTable({ onSort, onOpen, selectable = true, rank = true, height = null }) {
  const wrap = el('div', { class: 'tw', tabindex: '0' });
  if (height) wrap.style.height = height;
  const table = el('table', { class: 'grid' });
  const colgroup = el('colgroup');
  const thead = el('thead');
  const tbody = el('tbody');
  table.append(colgroup, thead, tbody);
  wrap.append(table);
  let state = { columns: [], rows: [], sorts: [] };
  let lastRange = [-1, -1];
  let rowH = ROW_H; // corrected from the real row height after the first render

  function headerCell(key) {
    const f = FIELD[key];
    const si = state.sorts.findIndex((s) => s.field === key);
    const arrow = si >= 0 ? (state.sorts[si].dir === 'desc' ? '▼' : '▲') + (state.sorts.length > 1 ? si + 1 : '') : '';
    const th = el('th', { scope: 'col', title: `${f.label}（クリックで並べ替え、Shift+クリックで並べ替え条件を追加）`, class: si >= 0 ? 'sorted' : '' },
      el('span', {}, f.short), arrow ? el('span', { class: 'arrow' }, arrow) : null);
    th.addEventListener('click', (e) => onSort && onSort(key, e.shiftKey));
    return th;
  }

  function renderHead() {
    clear(colgroup); clear(thead);
    colgroup.append(el('col', { style: { width: (selectable ? 262 : 234) + 'px' } }));
    for (const k of state.columns) colgroup.append(el('col', { style: { width: (WIDTH[k] || DEFAULT_W) + 'px' } }));
    const tr = el('tr');
    const nameSorted = state.sorts.findIndex((s) => s.field === 'name' || s.field === 'ch');
    const first = el('th', { class: 'stick' + (nameSorted >= 0 ? ' sorted' : ''), scope: 'col' },
      el('button', { type: 'button', class: 'linkbtn', onclick: (e) => onSort && onSort('ch', e.shiftKey), title: 'キャラ順で並べ替え' }, 'キャラ'),
      ' / ',
      el('button', { type: 'button', class: 'linkbtn', onclick: (e) => onSort && onSort('name', e.shiftKey), title: '技名で並べ替え' }, '技名'));
    tr.append(first);
    for (const k of state.columns) tr.append(headerCell(k));
    thead.append(tr);
  }

  function rowEl(item, idx) {
    if (item.g !== undefined) {
      return el('tr', { class: 'grp' }, el('td', { class: 'stick', colspan: String(state.columns.length + 1) }, `${item.g}（${item.count}件）`));
    }
    const m = item;
    const sel = Selection.has(m.id);
    const first = el('td', { class: 'stick' }, el('div', { class: 'stickin' },
      selectable ? el('input', { type: 'checkbox', checked: sel, 'aria-label': '比較に追加', dataset: { id: m.id } }) : null,
      rank ? el('span', { class: 'rank' }, String(m._rank)) : null,
      el('span', { class: 'chtag' }, charName(m.ch)),
      el('button', { type: 'button', class: 'mvbtn', dataset: { open: m.id }, title: m.name }, m.name)));
    const tr = el('tr', { class: sel ? 'selrow' : '' }, first);
    for (const k of state.columns) tr.append(el('td', { class: 'c-' + k }, renderCell(k, m)));
    return tr;
  }

  function renderBody(force = false) {
    const total = state.rows.length;
    const vh = wrap.clientHeight || 600;
    const start = Math.max(0, Math.floor(wrap.scrollTop / rowH) - 15);
    const end = Math.min(total, start + Math.ceil(vh / rowH) + 30);
    if (!force && start === lastRange[0] && end === lastRange[1]) return;
    lastRange = [start, end];
    clear(tbody);
    const colspan = String(state.columns.length + 1);
    if (start > 0) tbody.append(el('tr', { class: 'spacer', style: { height: start * rowH + 'px' } }, el('td', { colspan })));
    for (let i = start; i < end; i++) tbody.append(rowEl(state.rows[i], i));
    if (end < total) tbody.append(el('tr', { class: 'spacer', style: { height: (total - end) * rowH + 'px' } }, el('td', { colspan })));
    if (total === 0) tbody.append(el('tr', {}, el('td', { colspan, class: 'empty' }, '該当する技はありません')));
    // Keep the spacer arithmetic exact: use the height the browser really gave a row.
    const sample = tbody.querySelector('tr:not(.spacer):not(.grp)');
    const h = sample ? sample.getBoundingClientRect().height : 0;
    if (h > 0 && Math.abs(h - rowH) > 0.5) { rowH = h; lastRange = [-1, -1]; renderBody(true); }
  }

  wrap.addEventListener('scroll', () => renderBody());
  window.addEventListener('resize', () => renderBody(true));
  tbody.addEventListener('click', (e) => {
    const cb = e.target.closest('input[type=checkbox][data-id]');
    if (cb) { Selection.toggle(cb.dataset.id); cb.closest('tr').classList.toggle('selrow', cb.checked); return; }
    const b = e.target.closest('[data-open]');
    if (b && onOpen) onOpen(b.dataset.open);
  });

  return {
    root: wrap,
    update(next, { resetScroll = false } = {}) {
      const headChanged = next.columns !== state.columns || next.sorts !== state.sorts;
      state = { ...state, ...next };
      let r = 0;
      for (const it of state.rows) if (it.g === undefined) it._rank = ++r;
      if (headChanged) renderHead();
      if (resetScroll) wrap.scrollTop = 0;
      renderBody(true);
    },
    refresh() { renderBody(true); },
  };
}

// Flatten groups into table rows.
export function toRows(groups) {
  if (groups.length === 1 && groups[0].key === null) return groups[0].moves.map((m) => Object.create(m));
  const out = [];
  for (const g of groups) {
    out.push({ g: g.label, count: g.moves.length });
    for (const m of g.moves) out.push(Object.create(m));
  }
  return out;
}
