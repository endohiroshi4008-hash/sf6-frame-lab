// Page: キャラ別フレーム表 — one character's moves, filtered by category tabs, in the shared result view.
import { CATEGORIES, FIELD } from '../fields.js';
import { filterMoves, sortMoves, groupMoves } from '../engine.js';
import { el, clear, App, charName, acquiredChars, Selection, isPhone, copyUrl, onWhileMounted, debounce, chip } from './common.js';
import { createResultView, toRows } from './table.js';
import { openDetail } from './detail.js';
import { charPicker } from './pop.js';
import { PRESETS, effectiveColumns, cycleSort, sortDialog, columnsDialog, sortText, normalizeColState } from './columns.js';
import { textItem } from './describe.js';
import { phoneTools, menuSeg } from './phonebar.js';

function normalize(s, ch) {
  const cs = normalizeColState(s || {});
  return {
    cats: s && Array.isArray(s.cats) ? s.cats.filter((c) => CATEGORIES.includes(c)) : [],
    text: s && typeof s.text === 'string' ? s.text : '',
    sort: s && Array.isArray(s.sort) ? s.sort.filter((x) => FIELD[x.field]) : [],
    ...cs,
    grp: s && s.grp === 'cat' ? 'cat' : null,
    view: s && s.view === 'table' ? 'table' : 'list',
    ch,
  };
}

const urlState = (st) => {
  const o = {};
  if (st.cats.length) o.cats = st.cats;
  if (st.text) o.text = st.text;
  if (st.sort.length) o.sort = st.sort;
  if (st.pre !== 'main') o.pre = st.pre;
  if (st.pre === 'custom') o.cols = st.cols;
  if (st.hide.length) o.hide = st.hide;
  if (st.grp) o.grp = st.grp;
  if (st.view === 'table') o.view = 'table';
  return o;
};

export function renderCharacter(main, arg, urlSt, nav) {
  const chars = acquiredChars();
  const ch = App.charById[arg] ? arg : chars[0].id;
  const c = App.charById[ch];
  const st = normalize(urlSt, ch);
  if (!isPhone()) st.view = 'table';

  const charBtn = el('button', { type: 'button', class: 'btn charbtn caret deskonly', 'aria-haspopup': 'dialog', 'aria-label': `キャラクター：${c.name}（変更）` }, c.name);
  charBtn.addEventListener('click', () => charPicker(charBtn, { selected: ch, allowUnpublished: true, title: 'キャラクターを選ぶ',
    onPick: (id) => nav.go('char', id, { ...urlState(st), text: '' }) }));
  const meta = el('div', { class: 'charmeta' },
    c.health ? el('span', {}, '体力 ', el('b', {}, c.health.toLocaleString())) : null,
    el('span', {}, '技数 ', el('b', {}, String((App.byChar[ch] || []).length))),
    c.captured_at ? el('span', { class: 'deskonly' }, `取得 ${c.captured_at.slice(0, 10)}`) : null,
    el('a', { href: c.url, target: '_blank', rel: 'noopener noreferrer' }, '公式フレーム表'));
  main.append(el('h1', { class: 'sr' }, `${c.name}のフレーム表`), el('div', { class: 'charhead' }, charBtn, el('span', { class: 'charname phoneonly', 'aria-hidden': 'true' }, c.name), meta));
  // Phones: switch characters from the bottom of the screen (previous / pick / next).
  const order = acquiredChars().map((x) => x.id);
  if (!order.includes(ch)) order.push(ch);
  const at = order.indexOf(ch);
  const prevId = order[(at - 1 + order.length) % order.length], nextId = order[(at + 1) % order.length];
  const keep = () => ({ ...urlState(st), text: '' });
  const pickBtn = el('button', { type: 'button', class: 'btn caret grow', 'aria-haspopup': 'dialog', 'aria-label': `キャラクター：${c.name}（変更）` }, c.name);
  pickBtn.addEventListener('click', () => charPicker(pickBtn, { selected: ch, allowUnpublished: true, title: 'キャラクターを選ぶ', onPick: (id) => nav.go('char', id, keep()) }));
  main.append(el('div', { class: 'qbtns charbar phoneonly', role: 'group', 'aria-label': 'キャラクターの切り替え' },
    el('button', { type: 'button', class: 'btn', 'aria-label': `前のキャラ（${App.charById[prevId].name}）`, onclick: () => nav.go('char', prevId, keep()) }, '‹ ', el('span', { class: 'nb' }, App.charById[prevId].name)),
    pickBtn,
    el('button', { type: 'button', class: 'btn', 'aria-label': `次のキャラ（${App.charById[nextId].name}）`, onclick: () => nav.go('char', nextId, keep()) }, el('span', { class: 'nb' }, App.charById[nextId].name), ' ›')),
  );
  const space = el('div', { class: 'actspace phoneonly', 'aria-hidden': 'true' });

  if (c.status !== 'acquired') {
    main.append(el('div', { class: 'empty' }, el('strong', {}, `${c.name}のフレームデータは公式に未公開です`),
      el('p', {}, `データ取得日（${(c.checked_at || App.data.snapshot || '').slice(0, 10)}）の時点で、公式キャラクターページにフレームデータがありませんでした。`)), space);
    return;
  }

  const all = App.byChar[ch];
  const tabs = el('div', { class: 'cattabs', role: 'group', 'aria-label': '技分類（複数選べます）' });
  function drawTabs() {
    clear(tabs);
    tabs.append(chip(['全技 ', el('small', {}, String(all.length))], st.cats.length === 0, () => { st.cats = []; drawTabs(); update(true); }));
    for (const cat of CATEGORIES) {
      const k = all.filter((m) => m.cat === cat).length;
      if (!k) continue;
      tabs.append(chip([cat === 'スーパーアーツ' ? 'SA' : cat, ' ', el('small', {}, String(k))], st.cats.includes(cat), () => {
        st.cats = st.cats.includes(cat) ? st.cats.filter((x) => x !== cat) : [...st.cats, cat];
        drawTabs(); update(true);
        tabs.querySelectorAll('.chip')[1 + CATEGORIES.filter((x) => all.some((m) => m.cat === x)).indexOf(cat)]?.focus();
      }, { title: cat }));
    }
  }
  drawTabs();
  const tInput = el('input', { type: 'search', value: st.text, placeholder: 'この表の中で技名・コマンドを絞り込み', 'aria-label': '技名・コマンドで絞り込み' });
  const onText = debounce(() => { st.text = tInput.value; update(false); }, 150);
  tInput.addEventListener('input', onText);

  const view = createResultView({ showChar: false, onOpen: (id) => openDetail(id, nav), onSort: (key, add) => { st.sort = cycleSort(st.sort, key, add); update(true); }, label: `${c.name}の技` });
  view.onResize = () => update(false);
  const countEl = el('div', { class: 'count srphone', role: 'status', 'aria-live': 'polite' });
  const sortBtn = el('button', { type: 'button', class: 'btn sm deskonly', onclick: () => sortDialog(st.sort, (s) => { st.sort = s; update(true); }) });
  const colBtn = el('button', { type: 'button', class: 'btn sm deskonly', onclick: () => columnsDialog(st, query(), (x) => { Object.assign(st, x); update(true); }) });
  const grpSel = el('select', { 'aria-label': 'グループ化', class: 'deskonly' }, [['', 'グループなし'], ['cat', '技分類別']].map(([v, t]) => el('option', { value: v, selected: (st.grp || '') === v }, t)));
  grpSel.addEventListener('change', () => { st.grp = grpSel.value || null; update(true); });
  const crossBtn = el('button', { type: 'button', class: 'btn sm deskonly', title: 'キャラ・技分類・文字の条件を引き継いで全技横断検索を開きます。そこでキャラを外すと全キャラが対象になります。', onclick: () => {
    const items = [{ field: 'ch', op: 'any', vals: [ch] }];
    if (st.cats.length) items.push({ field: 'cat', op: 'any', vals: st.cats.slice() });
    const t = textItem(st.text);
    if (t) items.push(t);
    nav.go('search', null, { q: { type: 'group', op: 'and', items }, sort: st.sort });
  } }, 'この条件で横断検索へ');
  const selCount = el('span', { class: 'cnt' });
  const cmpBtn = el('button', { type: 'button', class: 'btn sm primary', onclick: () => nav.go('compare', null, { ids: Selection.get() }) }, '比較する', selCount);
  const ptools = phoneTools({ view, nav, menu: (close) => [
    el('button', { type: 'button', class: 'btn', onclick: () => { close(false); sortDialog(st.sort, (s) => { st.sort = s; update(true); }); } },
      st.sort.length ? `並べ替え：${sortText(st.sort)}` : '並べ替え（複数の項目で並べる）'),
    menuSeg('表示', [['list', '一覧'], ['table', '表']], st.view, (v) => { st.view = v; update(true); close(false); }),
    menuSeg('グループ', [['', 'なし'], ['cat', '技分類別']], st.grp || '', (v) => { st.grp = v || null; grpSel.value = v; update(true); close(false); }),
    st.view === 'table' ? el('button', { type: 'button', class: 'btn', onclick: () => { close(false); columnsDialog(st, query(), (x) => { Object.assign(st, x); update(true); }); } }, `表の列を選ぶ（${PRESETS[st.pre] ? PRESETS[st.pre].label : 'カスタム'}）`) : null,
    el('button', { type: 'button', class: 'btn', onclick: () => { close(false); crossBtn.click(); } }, 'この条件で全キャラを横断検索'),
  ] });
  const rbar = el('div', { class: 'rbar' }, countEl, el('span', { class: 'sep' }), sortBtn, colBtn, grpSel, crossBtn,
    el('button', { type: 'button', class: 'btn sm quiet deskonly', onclick: (e) => copyUrl(e.currentTarget) }, 'URLをコピー'), el('div', { class: 'selbox deskonly' }, cmpBtn), ptools.node);
  const infoHost = el('div', { class: 'row' });
  const tWrap = el('div', { class: 'qtext' }, tInput);
  if (isPhone()) { rbar.insertBefore(tWrap, ptools.node); tInput.placeholder = '技名・コマンドで絞り込み'; }
  main.append(el('div', { class: 'sbar' }, el('div', { class: 'line' }, tabs), isPhone() ? null : el('div', { class: 'line' }, tWrap)),
    el('section', { class: 'results', 'aria-label': `${c.name}の技` }, rbar, infoHost, view.root));
  main.append(space);
  const refreshSel = () => { const k = Selection.get().length; selCount.textContent = String(k); cmpBtn.disabled = k < 1; };
  onWhileMounted(rbar, 'selchange', refreshSel);
  refreshSel();

  function query() {
    const items = [];
    if (st.cats.length) items.push({ field: 'cat', op: 'any', vals: st.cats });
    const t = textItem(st.text);
    if (t) items.push(t);
    return { type: 'group', op: 'and', items };
  }

  const replaceUrl = debounce(() => nav.replace('char', ch, urlState(st), false), 400);
  function update(push) {
    const found = filterMoves(all, query());
    const sorted = sortMoves(found, st.sort, { charOrder: App.charOrder });
    const rows = toRows(groupMoves(sorted, st.grp));
    const mode = isPhone() && st.view === 'list' ? 'list' : 'table';
    const sw = (isPhone() ? 64 + 132 : 88 + 210) + 40 + (st.sort.length && !st.grp ? 44 : 0);
    const avail = (main.clientWidth || 1200) - sw - 2;
    const ec = effectiveColumns(st, null, st.sort, avail);
    view.update({ rows, cols: ec.cols, sorts: st.sort, qcols: ec.q, rank: st.sort.length > 0 && !st.grp, mode, lcount: [found.length, all.length, '技'],
      stats: ['startup', 'guard', 'hit', 'damage'],
      empty: el('div', { class: 'empty' }, el('strong', {}, '該当する技はありません'), el('p', {}, '技分類や文字の条件を見直してください。')) });
    clear(countEl).append(el('b', {}, String(found.length)), ` / ${all.length}技`);
    sortBtn.textContent = st.sort.length ? `並べ替え（${st.sort.length}）` : '並べ替え';
    sortBtn.title = sortText(st.sort);
    colBtn.textContent = `列：${PRESETS[st.pre] ? PRESETS[st.pre].label : 'カスタム'}`;
    clear(infoHost);
    if (ec.dropped.length && mode === 'table') infoHost.append(el('span', { class: 'note' }, `画面幅に合わせて「${ec.dropped.map((k) => FIELD[k].short).join('・')}」を省略しています。`));
    ptools.refresh();
    document.documentElement.style.setProperty('--bar-h', (rbar.offsetHeight || 0) + 'px');
    if (push) nav.replace('char', ch, urlState(st), true); else replaceUrl();
  }
  update(false);
  void charName;
}
