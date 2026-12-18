// Column presets, the column dialog, multi-key sorting and its dialog.
import { FIELD, FIELDS, COLUMN_KEYS } from '../fields.js';
import { el, clear, headLabel, SRC_LABEL, seg } from './common.js';
import { openDialog } from './pop.js';

// Data columns (キャラ and 技名 are always shown, fixed on the left).
export const DATA_KEYS = COLUMN_KEYS.filter((k) => k !== 'ch' && k !== 'name');

export const PRESETS = {
  main: { label: '主要性能', cols: ['startup', 'guard', 'hit', 'damage', 'cmd', 'active', 'recovery', 'cancel', 'total', 'attr', 'notes'], fit: true },
  frames: { label: 'フレーム詳細', cols: ['startup', 'active', 'act_first', 'act_last', 'act_dur', 'recovery', 'landing', 'total', 'hit', 'guard', 'cancel'] },
  dmg: { label: 'ダメージ・ゲージ', cols: ['damage', 'combo_scaling', 'sc_starter', 'sc_combo', 'sc_instant', 'sc_multiply', 'dgh', 'dlg', 'dlp', 'sa'] },
  inv: { label: '無敵・特殊条件', cols: ['startup', 'inv_type', 'inv_first', 'inv_last', 'attr', 'cancel', 'guard', 'notes'] },
  all: { label: '全項目', cols: DATA_KEYS },
};
export const PRESET_KEYS = Object.keys(PRESETS);

export const WIDTH = {
  startup: 58, active: 84, act_first: 70, act_last: 70, act_dur: 70, act_count: 74, recovery: 62, landing: 72, total: 70,
  hit: 70, guard: 70, cancel: 96, damage: 86, combo_scaling: 170, sc_starter: 78, sc_combo: 92, sc_instant: 78, sc_multiply: 78,
  dgh: 70, dlg: 82, dlp: 88, sa: 70, attr: 64, inv_type: 160, inv_first: 76, inv_last: 76, notes: 300, cat: 96, tag: 60, cmd: 180,
};
export const NUMERIC = new Set(FIELDS.filter((f) => f.type === 'num').map((f) => f.key));

// Columns a query searches on (shown first and highlighted).
export function queryFields(node, out = []) {
  if (!node) return out;
  if (node.type === 'group') { for (const n of node.items || []) queryFields(n, out); return out; }
  if (FIELD[node.field] && DATA_KEYS.includes(node.field) && !out.includes(node.field)) out.push(node.field);
  return out;
}

// Decide the columns to show. st: {pre, cols, hide}. Returns {cols, q (searched), hiddenQ (searched but hidden), dropped}.
export function effectiveColumns(st, query, sorts, avail) {
  const pre = PRESETS[st.pre] || null;
  const base = pre ? pre.cols : (st.cols || []);
  const hide = new Set(st.hide || []);
  const wanted = [...queryFields(query), ...(sorts || []).map((s) => s.field)].filter((k) => DATA_KEYS.includes(k));
  const q = [];
  const hiddenQ = [];
  for (const k of wanted) {
    if (q.includes(k) || hiddenQ.includes(k)) continue;
    if (hide.has(k)) hiddenQ.push(k); else q.push(k);
  }
  let cols = [...q, ...base.filter((k) => !q.includes(k) && !hide.has(k))];
  let dropped = [];
  if (pre && pre.fit && avail) {
    // Keep the searched columns and the four core numbers; drop low-priority columns that do not fit.
    const core = new Set([...q, 'startup', 'guard', 'hit', 'damage']);
    let used = cols.reduce((s, k) => s + (WIDTH[k] || 70), 0);
    for (let i = cols.length - 1; i >= 0 && used > avail; i--) {
      const k = cols[i];
      if (core.has(k)) continue;
      used -= k === 'notes' ? WIDTH.notes : (WIDTH[k] || 70);
      dropped.unshift(k);
      cols = cols.filter((x) => x !== k);
    }
    // notes is flexible: shown when at least 160px are left.
    if (cols.includes('notes') && used - WIDTH.notes + 160 > avail) { cols = cols.filter((k) => k !== 'notes'); dropped.unshift('notes'); }
  }
  return { cols, q, hiddenQ, dropped };
}

export function cycleSort(sorts, key, add) {
  const s = (sorts || []).map((x) => ({ ...x }));
  const i = s.findIndex((x) => x.field === key);
  if (add) {
    if (i < 0) s.push({ field: key, dir: 'asc' });
    else if (s[i].dir === 'asc') s[i].dir = 'desc';
    else s.splice(i, 1);
    return s;
  }
  if (s.length === 1 && i === 0) return s[0].dir === 'asc' ? [{ field: key, dir: 'desc' }] : [];
  return [{ field: key, dir: 'asc' }];
}

export function sortText(sorts) {
  if (!sorts || !sorts.length) return '並べ替え：公式表の順';
  return '並べ替え：' + sorts.map((s, i) => `${sorts.length > 1 ? i + 1 + '.' : ''}${headLabel(s.field)}${s.dir === 'desc' ? '（大きい順）' : '（小さい順）'}`).join(' → ');
}

const SORTABLE = ['ch', 'name', 'cat', ...DATA_KEYS.filter((k) => k !== 'cmd')];

// Sort dialog: priority list, works by touch (no Shift needed).
export function sortDialog(sorts, onApply) {
  let list = (sorts || []).map((x) => ({ ...x }));
  const box = el('div', { class: 'sortlist' });
  function draw() {
    clear(box);
    if (!list.length) box.append(el('p', { class: 'note' }, '並べ替えなし（キャラ順・公式表の順）'));
    list.forEach((s, i) => {
      const sel = el('select', { 'aria-label': `${i + 1}番目の並べ替え項目` },
        SORTABLE.map((k) => el('option', { value: k, selected: k === s.field }, FIELD[k].label)));
      sel.addEventListener('change', () => { s.field = sel.value; });
      box.append(el('div', { class: 'it' }, el('span', { class: 'n', 'aria-hidden': 'true' }, String(i + 1)), sel,
        seg([['asc', '小さい順'], ['desc', '大きい順']], s.dir, (v) => { s.dir = v; }, `${i + 1}番目の向き`),
        el('button', { type: 'button', class: 'btn icon quiet', 'aria-label': `${i + 1}番目を上へ`, disabled: i === 0, onclick: () => { list.splice(i - 1, 0, list.splice(i, 1)[0]); draw(); } }, '↑'),
        el('button', { type: 'button', class: 'btn icon quiet', 'aria-label': `${i + 1}番目を削除`, onclick: () => { list.splice(i, 1); draw(); } }, '×')));
    });
    box.append(el('div', { class: 'row' },
      el('button', { type: 'button', class: 'btn sm', disabled: list.length >= 4, onclick: () => {
        list.push({ field: SORTABLE.find((k) => !list.some((x) => x.field === k)) || 'startup', dir: 'asc' }); draw();
        box.querySelector('.it:last-of-type select')?.focus();
      } }, '＋ 並べ替え条件を追加'),
      el('span', { class: 'note' }, '同じ値のときは次の条件で比べます。値がない技（空欄・D など）は常に最後です。')));
  }
  draw();
  const d = openDialog({ title: '並べ替え', cls: 'coldlg', body: box, footer: [
    el('button', { type: 'button', class: 'btn', onclick: () => { list = []; draw(); } }, 'リセット'),
    el('button', { type: 'button', class: 'btn primary', onclick: () => { onApply(list); d.close(); } }, '適用')] });
  return d;
}

// Column dialog: presets + custom selection and order.
export function columnsDialog(st, query, onApply) {
  let pre = st.pre;
  let cols = (PRESETS[pre] ? PRESETS[pre].cols : st.cols || []).slice();
  let hide = new Set(st.hide || []);
  const searched = queryFields(query);
  const presetBox = el('div', { class: 'presets', role: 'group', 'aria-label': 'プリセット' });
  const listBox = el('ul', { class: 'collist' });
  function drawPresets() {
    clear(presetBox);
    for (const k of PRESET_KEYS) {
      presetBox.append(el('button', { type: 'button', class: 'chip', 'aria-pressed': String(pre === k), onclick: () => { pre = k; cols = PRESETS[k].cols.slice(); drawAll(); } }, PRESETS[k].label));
    }
    presetBox.append(el('button', { type: 'button', class: 'chip', 'aria-pressed': String(!PRESETS[pre]), onclick: () => { pre = 'custom'; drawAll(); } }, 'カスタム'));
  }
  function drawList() {
    clear(listBox);
    const order = [...cols, ...DATA_KEYS.filter((k) => !cols.includes(k))];
    order.forEach((k) => {
      const on = cols.includes(k) && !hide.has(k);
      const isQ = searched.includes(k);
      const cb = el('input', { type: 'checkbox', checked: on });
      cb.addEventListener('change', () => {
        pre = 'custom';
        if (cb.checked) { hide.delete(k); if (!cols.includes(k)) cols.push(k); }
        else { cols = cols.filter((x) => x !== k); if (isQ) hide.add(k); }
        drawAll();
      });
      const i = cols.indexOf(k);
      listBox.append(el('li', {},
        el('label', { class: 'chk' }, cb, el('span', {}, FIELD[k].label), isQ ? el('small', { class: 'note' }, '（検索中）') : null),
        el('span', { class: 'src' }, SRC_LABEL[FIELD[k].src]),
        el('button', { type: 'button', class: 'btn icon quiet sm', 'aria-label': `${FIELD[k].label}を上へ`, disabled: i <= 0, onclick: () => { pre = 'custom'; cols.splice(i - 1, 0, cols.splice(i, 1)[0]); drawAll(); } }, '↑'),
        el('button', { type: 'button', class: 'btn icon quiet sm', 'aria-label': `${FIELD[k].label}を下へ`, disabled: i < 0 || i >= cols.length - 1, onclick: () => { pre = 'custom'; cols.splice(i + 1, 0, cols.splice(i, 1)[0]); drawAll(); } }, '↓')));
    });
  }
  function drawAll() { drawPresets(); drawList(); }
  drawAll();
  const d = openDialog({ title: '表示する列', cls: 'coldlg', body: [
    el('p', { class: 'note' }, 'キャラ名と技名は常に左端に固定されます。検索・並べ替えに使っている項目は自動で表示されます（ここで外すと非表示のままになります）。'),
    presetBox, listBox], footer: [
    el('button', { type: 'button', class: 'btn', onclick: () => { pre = 'main'; cols = PRESETS.main.cols.slice(); hide = new Set(); drawAll(); } }, '初期設定に戻す'),
    el('button', { type: 'button', class: 'btn primary', onclick: () => {
      onApply(PRESETS[pre] ? { pre, cols: null, hide: [...hide] } : { pre: 'custom', cols: cols.slice(), hide: [...hide] });
      d.close();
    } }, '適用')] });
  return d;
}

// Normalise column state from a URL (also accepts URLs from before the redesign: cols only).
export function normalizeColState(s) {
  const pre = s && (PRESETS[s.pre] || s.pre === 'custom') ? s.pre : (s && Array.isArray(s.cols) ? 'custom' : 'main');
  const cols = pre === 'custom' ? (Array.isArray(s.cols) ? s.cols.filter((k) => DATA_KEYS.includes(k)) : []) : null;
  const hide = s && Array.isArray(s.hide) ? s.hide.filter((k) => DATA_KEYS.includes(k)) : [];
  return { pre, cols, hide };
}
