// Page: キャラクター別フレーム表
import { COLUMN_KEYS, CATEGORIES } from '../fields.js';
import { filterMoves, sortMoves, groupMoves } from '../engine.js';
import { el, clear, App, acquiredChars, debounce } from './common.js';
import { createTable, toRows } from './table.js';
import { openDetail } from './detail.js';
import { columnsDialog, sortEditor, cycleSort } from './controls.js';

const ALL_COLS = COLUMN_KEYS.filter((k) => k !== 'ch' && k !== 'name');

export function renderCharacter(main, charId, urlState, nav) {
  const chars = App.chars;
  const id = charId && App.charById[charId] ? charId : acquiredChars()[0].id;
  const c = App.charById[id];
  const st = {
    cats: Array.isArray(urlState?.cats) ? urlState.cats.filter((x) => CATEGORIES.includes(x)) : [],
    text: typeof urlState?.text === 'string' ? urlState.text : '',
    sort: Array.isArray(urlState?.sort) ? urlState.sort : [],
    cols: Array.isArray(urlState?.cols) ? urlState.cols.filter((k) => ALL_COLS.includes(k)) : ['cat', ...ALL_COLS.filter((k) => !['cat', 'tag', 'any'].includes(k))].filter((k) => ALL_COLS.includes(k)),
    grp: urlState?.grp === false ? false : true,
  };

  const chSel = el('select', { 'aria-label': 'キャラクター', class: 'chsel' });
  for (const x of chars) chSel.append(el('option', { value: x.id, selected: x.id === id }, x.name + (x.status !== 'acquired' ? '（フレームデータ未公開）' : '')));
  chSel.addEventListener('change', () => nav.go('char', chSel.value, { ...st, text: '' }));
  const chipBar = el('div', { class: 'charchips' }, chars.map((x) => el('a', {
    href: `#/char/${x.id}`, class: 'charchip' + (x.id === id ? ' on' : '') + (x.status !== 'acquired' ? ' off' : ''),
  }, x.name)));

  main.append(el('div', { class: 'pagehead' }, el('h1', {}, 'キャラクター別フレーム表'), chSel), chipBar);

  if (c.status !== 'acquired') {
    main.append(el('div', { class: 'warnbox' },
      el('h2', {}, `${c.name}：フレームデータ未公開`),
      el('p', {}, `公式のフレームデータのページは、${(c.checked_at || '').slice(0, 10)}の確認時点で公開されていませんでした。取得できなかったのではなく、公式に表がない状態です。公開後にデータを取り直すと表示されます。`),
      el('ul', {}, (c.observations || []).map((o) => el('li', {}, o))),
      el('p', {}, el('a', { href: c.url, target: '_blank', rel: 'noopener noreferrer' }, '公式ページ'))));
    return;
  }

  const capNote = c.id && App.byChar[id][0].fmt === 'accessibility_text_v1'
    ? el('p', { class: 'note' }, 'このキャラのデータは読み上げ用テキストから取得したため、コマンドは公式の文字表記のみ（方向・ボタン画像なし）です。') : null;

  const text = el('input', { type: 'search', value: st.text, placeholder: '技名・コマンドで絞り込み', 'aria-label': '技名・コマンドで絞り込み', class: 'txt' });
  const catBox = el('span', { class: 'chips' }, CATEGORIES.map((cat) => {
    const cb = el('input', { type: 'checkbox', checked: st.cats.includes(cat) });
    cb.addEventListener('change', () => { const s = new Set(st.cats); cb.checked ? s.add(cat) : s.delete(cat); st.cats = [...s]; update(true); });
    return el('label', { class: 'chip' }, cb, cat);
  }));
  const grpCb = el('input', { type: 'checkbox', checked: st.grp });
  grpCb.addEventListener('change', () => { st.grp = grpCb.checked; update(true); });
  const count = el('strong');
  const sortHost = el('span', { class: 'sorthost' });
  const cross = el('button', { type: 'button', title: '同じ分類・文字の条件で全キャラから探す', onclick: () => {
    const items = [];
    if (st.cats.length) items.push({ field: 'cat', op: 'any', vals: st.cats });
    if (st.text) items.push({ type: 'group', op: 'or', items: [{ field: 'name', op: 'contains', a: st.text }, { field: 'cmd', op: 'contains', a: st.text }] });
    nav.go('search', null, { q: { type: 'group', op: 'and', items }, sort: st.sort });
  } }, 'この条件で全キャラ検索');

  const table = createTable({ onSort: (k, add) => { st.sort = cycleSort(st.sort, k, add); update(true); }, onOpen: openDetail, rank: false });
  const toolbar = el('div', { class: 'toolbar' },
    el('span', {}, count, ` / ${App.byChar[id].length} 技`), text, catBox,
    el('label', { class: 'chip' }, grpCb, '分類ごとに区切る'), sortHost,
    el('button', { type: 'button', onclick: () => columnsDialog(st.cols, (cols) => { st.cols = cols; update(true); }) }, '表示列'),
    cross);
  main.append(el('p', { class: 'meta' }, `体力 ${c.health ?? '不明'}・公式表 ${c.rows} 行・取得 ${App.data.snapshot}　`,
    el('a', { href: c.url, target: '_blank', rel: 'noopener noreferrer' }, '公式フレーム表')), capNote, toolbar, table.root);

  text.addEventListener('input', () => update(false));
  let prevCols, prevSort;
  function update(structural) {
    st.text = text.value;
    const items = [{ field: 'ch', op: 'any', vals: [id] }];
    if (st.cats.length) items.push({ field: 'cat', op: 'any', vals: st.cats });
    if (st.text.trim()) items.push({ type: 'group', op: 'or', items: [{ field: 'name', op: 'contains', a: st.text }, { field: 'cmd', op: 'contains', a: st.text }] });
    const found = filterMoves(App.byChar[id], { type: 'group', op: 'and', items });
    const sorted = sortMoves(found, st.sort, { charOrder: App.charOrder });
    const groups = groupMoves(sorted, st.grp && !st.sort.length ? 'cat' : null);
    count.textContent = String(found.length);
    clear(sortHost).append(sortEditor(st.sort, (s) => { st.sort = s; update(true); }));
    if (!prevCols || prevCols.join() !== st.cols.join()) prevCols = st.cols.slice();
    if (!prevSort || JSON.stringify(prevSort) !== JSON.stringify(st.sort)) prevSort = structuredClone(st.sort);
    table.update({ columns: prevCols, sorts: prevSort, rows: toRows(groups) }, { resetScroll: structural });
    (structural ? () => nav.replace('char', id, st, true) : save)();
  }
  const save = debounce(() => nav.replace('char', id, st, false), 400);
  update(false);
}
