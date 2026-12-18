// Page: 全技横断検索 (also the ranking view: sort any field over all moves).
import { FIELD, COLUMN_KEYS, DEFAULT_COLUMNS } from '../fields.js';
import { filterMoves, sortMoves, groupMoves, emptyQuery, countConds } from '../engine.js';
import { el, clear, App, charName, Selection, debounce } from './common.js';
import { buildQueryEditor } from './query-builder.js';
import { createTable, toRows } from './table.js';
import { openDetail } from './detail.js';
import { columnsDialog, sortEditor, cycleSort } from './controls.js';

const n = (field, op, a, b) => ({ field, op, a: String(a), b: b === undefined ? '' : String(b), mode: 'single', ann: false });
export const EXAMPLES = [
  { label: 'ガード硬直差 −12～−9F', q: [n('guard', 'between', -12, -9)], sort: [{ field: 'guard', dir: 'asc' }] },
  { label: '発生4～6F かつ ガード −3F以上', q: [n('startup', 'between', 4, 6), n('guard', 'ge', -3)], sort: [{ field: 'startup', dir: 'asc' }] },
  { label: '発生10F以下 かつ ダメージ800以上', q: [n('startup', 'le', 10), n('damage', 'ge', 800)], sort: [{ field: 'startup', dir: 'asc' }] },
  { label: 'ガード時有利の通常技', q: [{ field: 'cat', op: 'any', vals: ['通常技'] }, n('guard', 'gt', 0)], sort: [{ field: 'guard', dir: 'desc' }] },
  { label: '持続5F以上', q: [n('act_dur', 'ge', 5)], sort: [{ field: 'act_dur', dir: 'desc' }] },
  { label: '飛び道具無敵（備考から抽出）', q: [{ field: 'inv_type', op: 'any', vals: ['飛び道具', '飛び道具（下半身）'] }], sort: [] },
  { label: '空中判定の打撃・空弾に無敵（対空無敵）', q: [{ field: 'inv_type', op: 'any', vals: ['空中判定の打撃・空弾'] }], sort: [] },
  { label: '完全無敵が1F目から', q: [{ field: 'inv_type', op: 'any', vals: ['完全'] }, n('inv_first', 'eq', 1)], sort: [{ field: 'startup', dir: 'asc' }] },
  { label: 'ケン・リュウ・ルークのしゃがみ中K', q: [{ field: 'ch', op: 'any', vals: ['ken', 'ryu', 'luke'] }, { field: 'name', op: 'prefix', a: 'しゃがみ中K' }], sort: [] },
  { label: '共通システムを除外', q: [{ field: 'cat', op: 'none', vals: ['共通システム'] }], sort: [] },
  { label: '発生8F以下・ガード−2F以上・ダメージ順', q: [n('startup', 'le', 8), n('guard', 'ge', -2)], sort: [{ field: 'damage', dir: 'desc' }, { field: 'startup', dir: 'asc' }] },
  { label: '発生が速い順（全技ランキング）', q: [{ field: 'cat', op: 'none', vals: ['共通システム'] }], sort: [{ field: 'startup', dir: 'asc' }] },
];

export function defaultSearchState() {
  return { q: emptyQuery(), sort: [], cols: DEFAULT_COLUMNS.filter((k) => k !== 'ch' && k !== 'name'), grp: null };
}

function normalize(s) {
  const d = defaultSearchState();
  if (!s || typeof s !== 'object') return d;
  const q = s.q && s.q.type === 'group' ? s.q : d.q;
  const cols = Array.isArray(s.cols) ? s.cols.filter((k) => COLUMN_KEYS.includes(k) && k !== 'ch' && k !== 'name') : d.cols;
  const sort = Array.isArray(s.sort) ? s.sort.filter((x) => FIELD[x.field]) : [];
  return { q, sort, cols, grp: s.grp === 'ch' || s.grp === 'cat' ? s.grp : null };
}

export function renderSearch(main, urlState, nav) {
  const st = normalize(urlState);
  const panel = el('div', { class: 'qpanel' });
  const results = el('div', { class: 'results' });
  const countEl = el('strong', { class: 'count' });
  const condCount = el('span', { class: 'badge' });
  const details = el('details', { class: 'qdetails', open: window.innerWidth > 900 || countConds(st.q) === 0 },
    el('summary', {}, '検索条件 ', condCount));
  const examples = el('div', { class: 'examples' }, el('span', { class: 'exlabel' }, '検索例：'),
    EXAMPLES.map((ex) => el('button', { type: 'button', class: 'ex', onclick: () => {
      nav.go('search', null, { ...st, q: { type: 'group', op: 'and', items: structuredClone(ex.q) }, sort: ex.sort }, true);
    } }, ex.label)));
  const noStun = el('p', { class: 'note' },
    '「ガード硬直時間（ガードさせた相手が動けない時間）」と「ヒット硬直時間」は公式表に載っていないため、検索項目にありません。「ガード硬直差」は攻め側から見た有利・不利の差です。');
  details.append(examples);
  panel.append(details);

  const table = createTable({
    onSort: (key, add) => { st.sort = cycleSort(st.sort, key, add); update(true); },
    onOpen: openDetail,
  });

  const grpSel = el('select', { 'aria-label': 'グループ化' },
    el('option', { value: '', selected: !st.grp }, 'グループなし'),
    el('option', { value: 'ch', selected: st.grp === 'ch' }, 'キャラ別'),
    el('option', { value: 'cat', selected: st.grp === 'cat' }, '技分類別'));
  grpSel.addEventListener('change', () => { st.grp = grpSel.value || null; update(true); });

  const selInfo = el('span', { class: 'selinfo' });
  const cmpBtn = el('button', { type: 'button', class: 'primary', onclick: () => nav.go('compare', null, { ids: Selection.get() }) }, '選択した技を比較');
  const selClear = el('button', { type: 'button', onclick: () => { Selection.clear(); table.refresh(); } }, '選択を解除');
  const sortHost = el('span', { class: 'sorthost' });

  const toolbar = el('div', { class: 'toolbar' },
    el('span', {}, countEl, ` 件 / ${App.moves.length.toLocaleString()} 技`),
    sortHost,
    grpSel,
    el('button', { type: 'button', onclick: () => columnsDialog(st.cols, (cols) => { st.cols = cols; update(true); }) }, '表示列'),
    el('button', { type: 'button', onclick: () => { st.q = emptyQuery(); st.sort = []; st.grp = null; nav.go('search', null, st, true); } }, '条件をすべて解除'),
    el('button', { type: 'button', onclick: (e) => copyUrl(e.target) }, 'URLをコピー'),
    selInfo, cmpBtn, selClear);

  function refreshSel() {
    if (!selInfo.isConnected && selInfo.dataset.ready) { document.removeEventListener('selchange', refreshSel); return; }
    selInfo.dataset.ready = '1';
    const k = Selection.get().length;
    selInfo.textContent = k ? `比較に選択中 ${k} 件` : '行のチェックで比較に追加';
    cmpBtn.disabled = k < 1;
    selClear.disabled = k < 1;
  }
  document.addEventListener('selchange', refreshSel);
  refreshSel();

  results.append(toolbar, noStun, table.root);
  main.append(el('div', { class: 'searchpage' }, panel, results));

  let prevCols = null, prevSort = null;
  function update(structural) {
    condCount.textContent = String(countConds(st.q));
    const found = filterMoves(App.moves, st.q);
    const sorted = sortMoves(found, st.sort, { charOrder: App.charOrder });
    const groups = groupMoves(sorted, st.grp, (k) => (st.grp === 'ch' ? charName(k) : k));
    countEl.textContent = found.length.toLocaleString();
    clear(sortHost).append(sortEditor(st.sort, (s) => { st.sort = s; update(true); }));
    const colsArg = prevCols && prevCols.join() === st.cols.join() ? prevCols : (prevCols = st.cols.slice());
    const sortArg = prevSort && JSON.stringify(prevSort) === JSON.stringify(st.sort) ? prevSort : (prevSort = structuredClone(st.sort));
    table.update({ columns: colsArg, sorts: sortArg, rows: toRows(groups) }, { resetScroll: true });
    (structural ? pushUrl : replaceUrl)();
  }
  const pushUrl = () => nav.replace('search', null, st, true);
  const replaceUrl = debounce(() => nav.replace('search', null, st, false), 400);

  buildQueryEditor(details, st.q, (structural) => update(structural));
  details.append(el('p', { class: 'note small' },
    '空欄・「ー」・D・文字表記・未取得の値は、数値条件には一致しません（NOTや不一致でも一致しません）。※付きの値や範囲・複数の値は、条件ごとの設定で含められます。'));
  update(false);
}

export async function copyUrl(btn) {
  try {
    await navigator.clipboard.writeText(location.href);
    const t = btn.textContent; btn.textContent = 'コピーしました'; setTimeout(() => { btn.textContent = t; }, 1500);
  } catch {
    prompt('このURLをコピーしてください', location.href);
  }
}
