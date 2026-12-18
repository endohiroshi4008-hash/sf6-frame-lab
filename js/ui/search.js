// Page: 全技横断検索 — search bar on top, results right under it; the searched numbers are always visible.
import { FIELD, CATEGORIES, DEFAULT_COLUMNS } from '../fields.js';
import { filterMoves, sortMoves, groupMoves, emptyQuery, countConds } from '../engine.js';
import { el, clear, App, charName, Selection, debounce, isPhone, copyUrl, parseIntInput, intInput, onWhileMounted, headLabel, chip } from './common.js';
import { buildQueryEditor, MISSING_NOTE } from './query-builder.js';
import { createResultView, toRows } from './table.js';
import { openDetail } from './detail.js';
import { charPicker, openPop } from './pop.js';
import { PRESETS, effectiveColumns, cycleSort, sortDialog, columnsDialog, sortText, normalizeColState, DATA_KEYS } from './columns.js';
import { phoneTools, menuSeg } from './phonebar.js';
import { describe, describeCond, isNegative, readQuick, setQuickItem, textItem, rangeItem, rangeStrings } from './describe.js';

const n = (field, op, a, b) => ({ field, op, a: String(a), b: b === undefined ? '' : String(b), mode: 'single', ann: false });
export const EXAMPLES = [
  { label: 'ガード硬直差が −12～−9F', q: [n('guard', 'between', -12, -9)], sort: [{ field: 'guard', dir: 'asc' }] },
  { label: '発生4～6F かつ ガード −3F以上', q: [n('startup', 'between', 4, 6), n('guard', 'ge', -3)], sort: [{ field: 'startup', dir: 'asc' }] },
  { label: '発生10F以下 かつ ダメージ800以上', q: [n('startup', 'le', 10), n('damage', 'ge', 800)], sort: [{ field: 'startup', dir: 'asc' }] },
  { label: 'ガードさせて有利な通常技', q: [{ field: 'cat', op: 'any', vals: ['通常技'] }, n('guard', 'gt', 0)], sort: [{ field: 'guard', dir: 'desc' }] },
  { label: '持続が5F以上', q: [n('act_dur', 'ge', 5)], sort: [{ field: 'act_dur', dir: 'desc' }] },
  { label: '飛び道具に無敵（備考から抽出）', q: [{ field: 'inv_type', op: 'any', vals: ['飛び道具', '飛び道具（下半身）'] }], sort: [] },
  { label: '空中の打撃・空弾に無敵（対空無敵）', q: [{ field: 'inv_type', op: 'any', vals: ['空中判定の打撃・空弾'] }], sort: [] },
  { label: '完全無敵が1F目から', q: [{ field: 'inv_type', op: 'any', vals: ['完全'] }, n('inv_first', 'eq', 1)], sort: [{ field: 'startup', dir: 'asc' }] },
  { label: 'ケン・リュウ・ルークのしゃがみ中K', q: [{ field: 'ch', op: 'any', vals: ['ken', 'ryu', 'luke'] }, { field: 'name', op: 'prefix', a: 'しゃがみ中K' }], sort: [] },
  { label: '共通システムを除外', q: [{ field: 'cat', op: 'none', vals: ['共通システム'] }], sort: [] },
  { label: '発生8F以下・ガード −2F以上をダメージ順', q: [n('startup', 'le', 8), n('guard', 'ge', -2)], sort: [{ field: 'damage', dir: 'desc' }, { field: 'startup', dir: 'asc' }] },
  { label: '発生が速い順（全技ランキング）', q: [{ field: 'cat', op: 'none', vals: ['共通システム'] }], sort: [{ field: 'startup', dir: 'asc' }] },
];

const OLD_DEFAULT = DEFAULT_COLUMNS.filter((k) => k !== 'ch' && k !== 'name').join();

export function normalizeSearchState(s) {
  const q = s && s.q && s.q.type === 'group' ? s.q : emptyQuery();
  if (!Array.isArray(q.items)) q.items = [];
  const sort = s && Array.isArray(s.sort) ? s.sort.filter((x) => FIELD[x.field]).map((x) => ({ field: x.field, dir: x.dir === 'desc' ? 'desc' : 'asc' })) : [];
  let cs = normalizeColState(s || {});
  // URLs from before the redesign carried the old default column list: show the new standard view instead.
  if (s && !s.pre && Array.isArray(s.cols) && s.cols.join() === OLD_DEFAULT) cs = { pre: 'main', cols: null, hide: [] };
  return { q, sort, ...cs, grp: s && (s.grp === 'ch' || s.grp === 'cat') ? s.grp : null, view: s && s.view === 'table' ? 'table' : 'list' };
}

const urlState = (st) => {
  const o = { q: st.q, sort: st.sort };
  if (st.pre !== 'main') o.pre = st.pre;
  if (st.pre === 'custom') o.cols = st.cols;
  if (st.hide.length) o.hide = st.hide;
  if (st.grp) o.grp = st.grp;
  if (st.view === 'table') o.view = 'table';
  return o;
};

// Quick numeric range box: 「発生 [  ] ～ [  ] F」.
function rangeBox(field, label, signed, state, apply) {
  const [a0, b0] = state.rs[field];
  const err = el('div', { class: 'errmsg', role: 'alert', hidden: true });
  const swapBtn = el('button', { type: 'button', class: 'btn sm', hidden: true }, '上下を入れ替える');
  const box = el('div', { class: 'rng', role: 'group', 'aria-label': `${FIELD[field].label}の範囲` });
  const minI = intInput({ value: a0, label: `${FIELD[field].label}の下限`, placeholder: '下限', signed, onInput: (v) => { state.rs[field][0] = v; check(); } });
  const maxI = intInput({ value: b0, label: `${FIELD[field].label}の上限`, placeholder: '上限', signed, onInput: (v) => { state.rs[field][1] = v; check(); } });
  minI.input.dataset.rng = field + ':0';
  maxI.input.dataset.rng = field + ':1';
  // One ± button for the box (toggles the sign of the focused or last edited side).
  box.append(el('span', { class: 'lab' }, label), minI.input, el('span', { class: 'til', 'aria-hidden': 'true' }, '～'), maxI.input, el('span', { class: 'unit' }, 'F'));
  if (signed) {
    let last = minI.input;
    for (const i of [minI.input, maxI.input]) i.addEventListener('focus', () => { last = i; });
    box.append(el('button', { type: 'button', class: 'btn pm', 'aria-label': `${FIELD[field].label}の入力中の値の正負を切り替え`, title: '正負を切り替え（スマホのキーボードにマイナスがない場合）',
      onmousedown: (e) => e.preventDefault(), onclick: () => {
        const p = parseIntInput(last.value);
        last.value = p.ok ? String(-p.n) : (last.value.trim().startsWith('-') ? last.value.trim().slice(1) : '-' + last.value.trim());
        last.dispatchEvent(new Event('input'));
        last.focus();
      } }, '±'));
  }
  function check() {
    const r = rangeItem(field, state.rs[field][0], state.rs[field][1], parseIntInput);
    err.hidden = !r.error;
    swapBtn.hidden = !r.swap;
    minI.input.classList.toggle('err', !!r.error);
    maxI.input.classList.toggle('err', !!r.error);
    if (r.error) {
      const cur = readQuick(state.st.q)[field];
      err.textContent = r.error + (cur ? `（現在の条件：${describeCond(cur)}）` : '');
      box.classList.toggle('has', !!cur);
      return;
    }
    box.classList.toggle('has', !!r.item);
    apply(field, r.item);
  }
  swapBtn.addEventListener('click', () => {
    state.rs[field].reverse();
    minI.input.value = state.rs[field][0]; maxI.input.value = state.rs[field][1];
    check();
    minI.input.focus();
  });
  box.classList.toggle('has', !!readQuick(state.st.q)[field]);
  const wrap = el('div', { class: 'rng-wrap' }, box, el('div', { class: 'row' }, err, swapBtn));
  // Show a stored reversed range (old URLs) instead of hiding it.
  const p0 = parseIntInput(a0), p1 = parseIntInput(b0);
  if (p0.ok && p1.ok && p0.n > p1.n) { err.hidden = false; err.textContent = `下限（${p0.n}）が上限（${p1.n}）より大きい条件です。${p1.n}～${p0.n} として判定しています。`; }
  wrap._sync = () => {
    for (const [i, inp] of [[0, minI.input], [1, maxI.input]]) if (document.activeElement !== inp) inp.value = state.rs[field][i];
    box.classList.toggle('has', !!readQuick(state.st.q)[field]);
  };
  return wrap;
}

export function renderSearch(main, urlSt, nav) {
  const st = normalizeSearchState(urlSt);
  if (!isPhone()) st.view = 'table';
  const quick0 = readQuick(st.q);
  const state = { st, rs: { startup: rangeStrings(quick0.startup), guard: rangeStrings(quick0.guard) }, advOpen: false };
  let lastCount = 0;

  // ---------- results ----------
  const view = createResultView({
    onOpen: (id) => openDetail(id, nav),
    onSort: (key, add) => { st.sort = cycleSort(st.sort, key, add); update({ push: true }); },
  });
  view.onResize = () => update({});

  const countEl = el('div', { class: 'count srphone', role: 'status', 'aria-live': 'polite' });
  const sortBtn = el('button', { type: 'button', class: 'btn sm deskonly', 'aria-haspopup': 'dialog', onclick: () => sortDialog(st.sort, (s) => { st.sort = s; update({ push: true }); }) });
  const colBtn = el('button', { type: 'button', class: 'btn sm deskonly', 'aria-haspopup': 'dialog', onclick: () => columnsDialog(st, st.q, (c) => { Object.assign(st, c); update({ push: true }); }) });
  const grpSel = el('select', { 'aria-label': 'グループ化', class: 'sm deskonly' },
    [['', 'グループなし'], ['ch', 'キャラ別'], ['cat', '技分類別']].map(([v, t]) => el('option', { value: v, selected: (st.grp || '') === v }, t)));
  grpSel.addEventListener('change', () => { st.grp = grpSel.value || null; update({ push: true }); });
  const urlBtn = el('button', { type: 'button', class: 'btn sm quiet deskonly', onclick: (e) => copyUrl(e.currentTarget) }, 'URLをコピー');
  const selCount = el('span', { class: 'cnt' });
  const cmpBtn = el('button', { type: 'button', class: 'btn sm primary', onclick: () => nav.go('compare', null, { ids: Selection.get() }) }, '比較する', selCount);
  const selClear = el('button', { type: 'button', class: 'btn sm quiet', onclick: () => { Selection.clear(); view.refresh(); } }, '選択解除');
  const selBox = el('div', { class: 'selbox deskonly' }, el('span', { class: 'note' }, '行の ✓ で比較に追加'), cmpBtn, selClear);
  const ptools = phoneTools({ view, nav, menu: (close) => [
    el('button', { type: 'button', class: 'btn', onclick: () => { close(false); sortDialog(st.sort, (s) => { st.sort = s; update({ push: true }); }); } },
      st.sort.length ? `並べ替え：${sortText(st.sort)}` : '並べ替え（複数の項目で並べる）'),
    menuSeg('表示', [['list', '一覧'], ['table', '表']], st.view, (v) => { st.view = v; update({ push: true }); close(false); }),
    menuSeg('グループ', [['', 'なし'], ['ch', 'キャラ別'], ['cat', '技分類別']], st.grp || '', (v) => { st.grp = v || null; grpSel.value = v; update({ push: true }); close(false); }),
    st.view === 'table' ? el('button', { type: 'button', class: 'btn', onclick: () => { close(false); columnsDialog(st, st.q, (c) => { Object.assign(st, c); update({ push: true }); }); } }, `表の列を選ぶ（${PRESETS[st.pre] ? PRESETS[st.pre].label : 'カスタム'}）`) : null,
    el('button', { type: 'button', class: 'btn', onclick: (e) => { close(false); openExamples(menuAnchor(e)); } }, '検索例から選ぶ'),
  ] });
  const menuAnchor = () => ptools.node.lastElementChild;
  const rbar = el('div', { class: 'rbar' }, countEl, el('span', { class: 'sep' }), sortBtn, colBtn, grpSel, urlBtn, selBox, ptools.node);
  const infoHost = el('div', { class: 'row' });
  const results = el('section', { class: 'results', 'aria-label': '検索結果' }, rbar, infoHost, view.root);

  function refreshSel() {
    const k = Selection.get().length;
    selCount.textContent = String(k);
    cmpBtn.disabled = k < 1;
    selClear.hidden = k < 1;
    selBox.classList.toggle('none', k < 1);
    selBox.querySelector('.note').hidden = k > 0;
  }
  onWhileMounted(results, 'selchange', refreshSel);

  // ---------- quick bar ----------
  const qInput = el('input', { type: 'search', value: quick0.text ? quick0.text.items[0].a : '', placeholder: '技名・コマンドで検索', 'aria-label': '技名・コマンドで検索', enterkeyhint: 'search' });
  const qWrap = el('div', { class: 'qtext' }, qInput);
  if (isPhone()) rbar.insertBefore(qWrap, ptools.node);
  const chBtn = el('button', { type: 'button', class: 'btn caret', 'aria-haspopup': 'dialog' });
  const catBtn = el('button', { type: 'button', class: 'btn caret', 'aria-haspopup': 'dialog' });
  const advBtn = el('button', { type: 'button', class: 'btn', 'aria-expanded': 'false', 'aria-controls': 'fpanel' });
  const exBtn = el('button', { type: 'button', class: 'btn quiet caret deskonly', 'aria-haspopup': 'menu' }, '検索例');
  const ranges = el('div', { class: 'row deskonly' },
    rangeBox('startup', '発生', false, state, applyQuick),
    rangeBox('guard', 'ガード硬直差', true, state, applyQuick));
  const applied = el('div', { class: 'applied', 'aria-label': '適用中の条件' });
  const sbar = el('div', { class: 'sbar', role: 'search' },
    el('div', { class: 'line' }, isPhone() ? null : qWrap, el('div', { class: 'qbtns' }, chBtn, catBtn, advBtn), ranges, exBtn),
    applied);

  // ---------- detailed panel (side panel on PC, full-screen sheet on tablets / phones) ----------
  const qsum = el('p', { class: 'qsummary', 'aria-live': 'polite' });
  const qbHost = el('div');
  const sheetQ = el('input', { type: 'search', value: qInput.value, placeholder: '技名・コマンド', 'aria-label': '技名・コマンドで検索' });
  const sheetRanges = el('div', { class: 'sect' },
    el('span', { class: 'label' }, '数値の範囲（両端を含む・片側だけでも可）'),
    rangeBox('startup', '発生', false, state, applyQuick),
    rangeBox('guard', 'ガード硬直差', true, state, applyQuick));
  const sheetChips = el('div', { class: 'sect' });
  const seeBtn = el('button', { type: 'button', class: 'btn primary', onclick: () => togglePanel(false) });
  const panel = el('aside', { class: 'fpanel', id: 'fpanel', 'aria-label': '詳細条件' },
    el('header', {}, el('h2', {}, isPhone() ? '絞り込み' : '詳細条件'), el('button', { type: 'button', class: 'close', 'aria-label': isPhone() ? '絞り込みを閉じる' : '詳細条件を閉じる', onclick: () => togglePanel(false) }, '×')),
    el('div', { class: 'body' },
      el('div', { class: 'quickonly' }, el('div', { class: 'sect' }, el('label', { class: 'label' }, '技名・コマンド'), sheetQ), sheetChips, sheetRanges,
        el('div', { class: 'sect' }, el('button', { type: 'button', class: 'btn caret', 'aria-haspopup': 'menu', onclick: (e) => openExamples(e.currentTarget) }, '検索例から選ぶ'))),
      el('div', { class: 'sect' }, el('span', { class: 'label' }, '現在の条件'), qsum),
      qbHost,
      el('p', { class: 'note' }, MISSING_NOTE)),
    el('footer', {}, el('button', { type: 'button', class: 'btn', onclick: () => clearAll() }, '全解除'), seeBtn));
  const page = el('div', { class: 'searchpage' }, panel, results);

  main.append(el('h1', { class: 'sr' }, '全技横断検索'), sbar, page, el('div', { class: 'actspace phoneonly', 'aria-hidden': 'true' }));
  const editor = buildQueryEditor(qbHost, st.q, (structural) => {
    if (structural) editor.setRoot(st.q);
    syncQuickFromQuery();
    update({ push: structural });
  });

  function togglePanel(open) {
    state.advOpen = open;
    page.classList.toggle('withpanel', open);
    advBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      editor.setRoot(st.q);
      // Phones: no keyboard popping up over the sheet; focus its close button instead.
      const f = panel.querySelector(isPhone() ? 'header .close' : window.innerWidth <= 1100 ? '.quickonly input' : '.qb select, .qb button');
      if (f) f.focus();
      document.body.classList.toggle('noscroll', window.innerWidth <= 1100);
    } else {
      document.body.classList.remove('noscroll');
      advBtn.focus();
    }
    drawBarButtons();
  }
  advBtn.addEventListener('click', () => togglePanel(!state.advOpen));
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape' && window.innerWidth <= 1100) togglePanel(false); });

  // ---------- quick bar logic ----------
  function applyQuick(kind, item) {
    setQuickItem(st, kind, item);
    if (state.advOpen) editor.setRoot(st.q);
    for (const r of [...ranges.children, ...sheetRanges.querySelectorAll('.rng-wrap')]) if (r._sync) r._sync();
    update({ push: false });
  }
  const onText = debounce((v) => applyQuick('text', textItem(v)), 150);
  qInput.addEventListener('input', () => { sheetQ.value = qInput.value; onText(qInput.value); });
  sheetQ.addEventListener('input', () => { qInput.value = sheetQ.value; onText(sheetQ.value); });
  qInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { onText.flush(qInput.value); pushUrl(); } });

  function charsOf(kind) { const it = readQuick(st.q)[kind]; return new Set(it ? it.vals : []); }
  function pickChars(anchor) {
    const sel = charsOf('ch');
    charPicker(anchor, { multi: true, selected: sel, title: 'キャラクターで絞り込み',
      onChange: () => { applyQuick('ch', sel.size ? { field: 'ch', op: 'any', vals: [...sel] } : null); drawBarButtons(); },
      onClose: () => pushUrl() });
  }
  function catPop(anchor) {
    openPop(anchor, (close) => {
      const sel = charsOf('cat');
      const box = el('div', { class: 'chips', role: 'group', 'aria-label': '技分類' });
      const draw = () => {
        clear(box);
        for (const c of CATEGORIES) {
          box.append(chip(c, sel.has(c), () => {
            if (sel.has(c)) sel.delete(c); else sel.add(c);
            applyQuick('cat', sel.size ? { field: 'cat', op: 'any', vals: [...sel] } : null);
            drawBarButtons(); draw();
            box.querySelectorAll('.chip')[CATEGORIES.indexOf(c)]?.focus();
          }));
        }
      };
      draw();
      return el('div', {}, el('div', { class: 'phead' }, el('span', { class: 'grow' }, '技分類で絞り込み（複数可）'),
        el('button', { type: 'button', class: 'close', 'aria-label': '閉じる', onclick: () => close() }, '×')), box,
      el('div', { class: 'foot2 row' }, el('button', { type: 'button', class: 'btn sm', onclick: () => { sel.clear(); applyQuick('cat', null); drawBarButtons(); draw(); } }, '解除'),
        el('button', { type: 'button', class: 'btn sm primary', onclick: () => close() }, '決定')));
    }, { label: '技分類で絞り込み', onClose: () => pushUrl() });
  }
  chBtn.addEventListener('click', () => pickChars(chBtn));
  catBtn.addEventListener('click', () => catPop(catBtn));
  function openExamples(anchor) {
    openPop(anchor, (close) => el('div', {},
    el('div', { class: 'phead' }, el('span', { class: 'grow' }, '検索例'), el('button', { type: 'button', class: 'close', 'aria-label': '閉じる', onclick: () => close() }, '×')),
    el('p', { class: 'note' }, '選ぶと、いまの条件と並べ替えを置き換えます（表示列はそのままです）。'),
    el('div', { class: 'menu', role: 'menu' }, EXAMPLES.map((ex) => el('button', { type: 'button', role: 'menuitem', onclick: () => {
      close(false);
      document.body.classList.remove('noscroll');
      nav.go('search', null, { ...urlState(st), q: { type: 'group', op: 'and', items: structuredClone(ex.q) }, sort: ex.sort });
    } }, ex.label, el('small', {}, describe({ type: 'group', op: 'and', items: ex.q }))))),
    ), { label: '検索例' });
  }
  exBtn.addEventListener('click', () => openExamples(exBtn));

  function drawBarButtons() {
    const ch = charsOf('ch'), cat = charsOf('cat');
    clear(chBtn).append(...(ch.size ? [ch.size <= 2 ? [...ch].map(charName).join('・') : `キャラ ${ch.size}人`] : ['キャラ', el('span', { class: 'deskonly' }, '：全員')]));
    chBtn.classList.toggle('on', ch.size > 0);
    clear(catBtn).append(...(cat.size ? [cat.size <= 2 ? [...cat].join('・') : `技分類 ${cat.size}`] : ['技分類', el('span', { class: 'deskonly' }, '：すべて')]));
    catBtn.classList.toggle('on', cat.size > 0);
    const quick = readQuick(st.q);
    const extra = countConds(st.q) - ['text', 'ch', 'cat', 'startup', 'guard'].filter((k) => quick[k]).length - (quick.text ? 1 : 0);
    if (isPhone()) {
      const all = countConds(st.q);
      clear(advBtn).append('絞り込み');
      if (all > 0) advBtn.append(el('span', { class: 'cnt', 'aria-label': `条件${all}件` }, String(all)));
      advBtn.classList.toggle('on', all > 0);
    } else {
      clear(advBtn).append(state.advOpen ? '詳細条件を閉じる' : '詳細条件');
      if (extra > 0) advBtn.append(el('span', { class: 'cnt', 'aria-label': `ほかに${extra}件` }, String(extra)));
    }
    const catChips = el('div', { class: 'chips', role: 'group', 'aria-label': '技分類（複数可）' }, CATEGORIES.map((c) => chip(c === 'スーパーアーツ' ? 'SA' : c, cat.has(c), () => {
      if (cat.has(c)) cat.delete(c); else cat.add(c);
      applyQuick('cat', cat.size ? { field: 'cat', op: 'any', vals: [...cat] } : null);
      drawBarButtons();
      sheetChips.querySelectorAll('.chips .chip')[CATEGORIES.indexOf(c)]?.focus();
    }, { title: c })));
    clear(sheetChips).append(el('span', { class: 'label' }, 'キャラクター'),
      el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn caret', onclick: (e) => pickChars(e.currentTarget) }, chBtn.textContent)),
      el('span', { class: 'label' }, '技分類（複数可）'), catChips);
  }

  function syncQuickFromQuery() {
    const quick = readQuick(st.q);
    const t = quick.text ? quick.text.items[0].a : '';
    if (document.activeElement !== qInput) qInput.value = t;
    if (document.activeElement !== sheetQ) sheetQ.value = t;
    for (const f of ['startup', 'guard']) {
      const [a, b] = rangeStrings(quick[f]);
      const active = document.activeElement && document.activeElement.dataset && (document.activeElement.dataset.rng || '').startsWith(f);
      if (!active) state.rs[f] = [a, b];
    }
    for (const r of [...ranges.children, ...sheetRanges.querySelectorAll('.rng-wrap')]) if (r._sync) r._sync();
    drawBarButtons();
  }

  function clearAll() {
    st.q = emptyQuery();
    state.rs = { startup: ['', ''], guard: ['', ''] };
    editor.setRoot(st.q);
    syncQuickFromQuery();
    update({ push: true });
    qInput.focus();
  }

  // ---------- applied conditions ----------
  function drawApplied() {
    clear(applied);
    const q = st.q;
    const items = q.op === 'and' && !q.not ? q.items : (q.items.length ? [q] : []);
    const real = items.filter((it) => countConds(it) > 0);
    if (!real.length) { applied.hidden = true; return; }
    applied.hidden = false;
    applied.append(el('span', { class: 'label' }, q.op === 'or' && !q.not ? 'いずれかを満たす' : '適用中'));
    for (const it of real) {
      const text = describe(it);
      applied.append(el('span', { class: 'tag' + (isNegative(it) ? ' neg' : '') },
        el('span', { title: text }, text),
        el('button', { type: 'button', 'aria-label': `条件「${text}」を外す`, onclick: () => {
          if (it === q) st.q = emptyQuery();
          else q.items.splice(q.items.indexOf(it), 1);
          editor.setRoot(st.q);
          syncQuickFromQuery();
          update({ push: true });
          (applied.querySelector('.tag button') || qInput).focus();
        } }, '×')));
    }
    applied.append(el('button', { type: 'button', class: 'btn sm quiet', onclick: clearAll }, 'すべて解除'));
  }

  // ---------- update ----------
  const pushUrl = () => nav.replace('search', null, urlState(st), true);
  const replaceUrl = debounce(() => nav.replace('search', null, urlState(st), false), 400);

  function update({ push = false } = {}) {
    const t0 = performance.now();
    const found = filterMoves(App.moves, st.q);
    const sorted = sortMoves(found, st.sort, { charOrder: App.charOrder });
    const groups = groupMoves(sorted, st.grp, (k) => (st.grp === 'ch' ? charName(k) : k));
    const rows = toRows(groups);
    const mode = isPhone() && st.view === 'list' ? 'list' : 'table';
    const sw = (isPhone() ? 64 + 132 : 88 + 210) + 40 + (st.sort.length && !st.grp ? 44 : 0);
    const avail = (results.clientWidth || main.clientWidth || 1200) - sw - 2;
    const ec = effectiveColumns(st, st.q, st.sort, avail);
    const extras = ec.q.filter((k) => !['startup', 'guard', 'hit'].includes(k)).slice(0, (window.innerWidth || 0) >= 390 ? 2 : 1);
    const empty = el('div', { class: 'empty' }, el('strong', {}, '条件に一致する技はありません'),
      el('p', {}, '条件を減らすか、範囲を広げてください。空欄・D・ー・文字表記・未取得の値は数値の条件に一致しません。'),
      countConds(st.q) ? el('button', { type: 'button', class: 'btn', onclick: clearAll }, '条件をすべて解除') : null);
    view.update({ rows, cols: ec.cols, sorts: st.sort, qcols: ec.q, rank: st.sort.length > 0 && !st.grp, mode, empty, lcount: [found.length, App.moves.length],
      stats: [...new Set(['startup', 'guard', 'hit', 'damage', ...extras])] });
    lastCount = found.length;
    clear(countEl).append(el('b', {}, found.length.toLocaleString()), ` / ${App.moves.length.toLocaleString()}件`);
    countEl.title = countConds(st.q) ? describe(st.q) : '条件なし（全技）';
    sortBtn.textContent = st.sort.length ? `並べ替え（${st.sort.length}）` : '並べ替え';
    sortBtn.title = sortText(st.sort);
    sortBtn.classList.toggle('on', st.sort.length > 0);
    colBtn.textContent = `列：${PRESETS[st.pre] ? PRESETS[st.pre].label : 'カスタム'}`;
    // Notices: searched columns that are hidden on purpose, columns left out for width.
    clear(infoHost);
    if (ec.hiddenQ.length) {
      infoHost.append(el('span', { class: 'hiddeninfo', role: 'note' },
        `検索・並べ替えに使っている「${ec.hiddenQ.map(headLabel).join('・')}」の列を非表示にしています`,
        el('button', { type: 'button', class: 'btn sm', onclick: () => { st.hide = st.hide.filter((k) => !ec.hiddenQ.includes(k)); update({ push: true }); } }, '表示する')));
    }
    if (ec.dropped.length && mode === 'table') {
      infoHost.append(el('span', { class: 'note' }, `画面幅に合わせて「${ec.dropped.map(headLabel).join('・')}」を省略しています。`,
        el('button', { type: 'button', class: 'btn sm quiet', onclick: () => columnsDialog(st, st.q, (c) => { Object.assign(st, c); update({ push: true }); }) }, '列を選ぶ')));
    }
    if (!countConds(st.q)) infoHost.append(el('span', { class: 'note' }, '条件なし：全技を公式表の順に表示しています。'));
    seeBtn.textContent = `結果を見る（${found.length.toLocaleString()}件）`;
    qsum.textContent = countConds(st.q) ? describe(st.q) : '条件はありません（全技を表示）';
    drawApplied();
    drawBarButtons();
    refreshSel();
    ptools.refresh();
    App.perf.lastSearch = performance.now() - t0;
    setBarHeight();
    if (push) pushUrl(); else replaceUrl();
  }

  function setBarHeight() {
    const h = rbar.offsetHeight || 0;
    document.documentElement.style.setProperty('--bar-h', h + 'px');
  }

  update({});
  void lastCount;
  void DATA_KEYS;
}
