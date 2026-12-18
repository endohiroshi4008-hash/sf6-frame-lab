// Small shared controls: sort editor, column chooser, sort cycling.
import { FIELD, COLUMN_KEYS, DEFAULT_COLUMNS } from '../fields.js';
import { el, clear } from './common.js';

// Click: make this the only sort (asc -> desc -> off). Shift+click: add / toggle as an extra key.
export function cycleSort(sorts, key, add) {
  const i = sorts.findIndex((s) => s.field === key);
  if (add) {
    const next = sorts.map((s) => ({ ...s }));
    if (i < 0) next.push({ field: key, dir: 'asc' });
    else if (next[i].dir === 'asc') next[i].dir = 'desc';
    else next.splice(i, 1);
    return next;
  }
  if (i === 0 && sorts.length === 1) {
    return sorts[0].dir === 'asc' ? [{ field: key, dir: 'desc' }] : [];
  }
  return [{ field: key, dir: 'asc' }];
}

const SORTABLE = ['ch', 'name', ...COLUMN_KEYS.filter((k) => k !== 'ch' && k !== 'name')];

export function sortEditor(sorts, onChange) {
  const box = el('span', { class: 'sorted-list' }, el('span', { class: 'lbl' }, '並べ替え：'));
  sorts.forEach((s, i) => {
    const f = el('select', { 'aria-label': `並べ替え${i + 1}の項目` });
    for (const k of SORTABLE) f.append(el('option', { value: k, selected: k === s.field }, FIELD[k].short));
    const d = el('select', { 'aria-label': `並べ替え${i + 1}の向き` },
      el('option', { value: 'asc', selected: s.dir !== 'desc' }, '昇順'),
      el('option', { value: 'desc', selected: s.dir === 'desc' }, '降順'));
    const x = el('button', { type: 'button', class: 'del', 'aria-label': 'この並べ替えを削除' }, '×');
    f.addEventListener('change', () => { const n = sorts.map((y) => ({ ...y })); n[i].field = f.value; onChange(n); });
    d.addEventListener('change', () => { const n = sorts.map((y) => ({ ...y })); n[i].dir = d.value; onChange(n); });
    x.addEventListener('click', () => { const n = sorts.map((y) => ({ ...y })); n.splice(i, 1); onChange(n); });
    box.append(el('span', { class: 'sortitem' }, `${i + 1}.`, f, d, x));
  });
  const add = el('select', { 'aria-label': '並べ替えを追加' }, el('option', { value: '' }, sorts.length ? '＋追加' : '（公式表の順）＋追加'));
  for (const k of SORTABLE) if (!sorts.some((s) => s.field === k)) add.append(el('option', { value: k }, FIELD[k].short));
  add.addEventListener('change', () => { if (add.value) onChange([...sorts.map((y) => ({ ...y })), { field: add.value, dir: 'asc' }]); });
  box.append(add);
  return box;
}

export function columnsDialog(cols, onApply) {
  const keys = COLUMN_KEYS.filter((k) => k !== 'ch' && k !== 'name');
  let order = [...cols, ...keys.filter((k) => !cols.includes(k))];
  const on = new Set(cols);
  const dlg = el('dialog', { class: 'coldlg', 'aria-label': '表示列' });
  const list = el('ol', { class: 'collist' });
  function render() {
    clear(list);
    order.forEach((k, i) => {
      const cb = el('input', { type: 'checkbox', checked: on.has(k) });
      cb.addEventListener('change', () => { cb.checked ? on.add(k) : on.delete(k); });
      const up = el('button', { type: 'button', 'aria-label': '上へ', disabled: i === 0 }, '↑');
      const down = el('button', { type: 'button', 'aria-label': '下へ', disabled: i === order.length - 1 }, '↓');
      up.addEventListener('click', () => { [order[i - 1], order[i]] = [order[i], order[i - 1]]; render(); });
      down.addEventListener('click', () => { [order[i + 1], order[i]] = [order[i], order[i + 1]]; render(); });
      list.append(el('li', {}, el('label', {}, cb, FIELD[k].label), el('span', { class: 'mv' }, up, down)));
    });
  }
  render();
  dlg.append(
    el('h2', {}, '表示する列と順番'),
    el('p', { class: 'note' }, 'キャラ名と技名は左端に常に表示されます。'),
    list,
    el('div', { class: 'dlgbtns' },
      el('button', { type: 'button', onclick: () => { order = [...DEFAULT_COLUMNS.filter((k) => k !== 'ch' && k !== 'name'), ...keys.filter((k) => !DEFAULT_COLUMNS.includes(k))]; on.clear(); DEFAULT_COLUMNS.forEach((k) => on.add(k)); render(); } }, '初期設定に戻す'),
      el('button', { type: 'button', onclick: () => { keys.forEach((k) => on.add(k)); render(); } }, 'すべて表示'),
      el('button', { type: 'button', onclick: () => dlg.close() }, 'キャンセル'),
      el('button', { type: 'button', class: 'primary', onclick: () => { onApply(order.filter((k) => on.has(k))); dlg.close(); } }, '適用')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}
