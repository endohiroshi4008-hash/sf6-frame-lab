// Move detail: side panel on wide screens, full screen on phones.
// Order: performance → notes and conditions → official text → values used for search and calculation.
import { FIELDS } from '../fields.js';
import { el, App, charName, renderCell, renderCommand, Selection, SRC_LABEL, officialLink, onWhileMounted } from './common.js';
import { USAGE, usageClass } from '../calc.js';

let current = null;

export function closeDetail(silent = false) {
  if (!current) return;
  const d = current;
  current = null;
  if (silent) d._silent = true;
  d.close();
}

const STAT_KEYS = [['startup', '発生'], ['active', '持続'], ['recovery', '硬直'], ['hit', 'ヒット'], ['guard', 'ガード'], ['damage', 'ダメージ']];

let origin = null;
export function openDetail(id, nav, opts = {}) {
  const m = App.byId[id];
  if (!m) return;
  const stepping = !!current;
  const back = stepping && origin ? origin : document.activeElement;
  origin = back;
  closeDetail(true);
  const scrollY = window.scrollY;
  const dlg = el('dialog', { class: 'detail', 'aria-labelledby': 'dtitle' });
  current = dlg;

  const selBtn = el('button', { type: 'button', class: 'btn sm' });
  const drawSel = () => {
    const on = Selection.has(m.id);
    selBtn.textContent = on ? '比較から外す' : '比較に追加';
    selBtn.setAttribute('aria-pressed', String(on));
  };
  selBtn.addEventListener('click', () => { Selection.toggle(m.id); drawSel(); });
  onWhileMounted(selBtn, 'selchange', drawSel);
  drawSel();

  const go = (page, arg, state) => { dlg.close(); if (nav) nav.go(page, arg, state); else location.hash = `#/${page}`; };
  const actions = el('div', { class: 'dactions' },
    selBtn,
    el('button', { type: 'button', class: 'btn sm', onclick: () => go('compare', null, { ids: [...new Set([...Selection.get(), m.id])] }) }, '比較を開く'),
    el('button', { type: 'button', class: 'btn sm', title: 'この技をガードした側の確定反撃の候補を探します', onclick: () => go('punish', null, { opp: m.ch, mv: m.id, how: 'only' }) }, '相手の技として反撃を探す'),
    el('button', { type: 'button', class: 'btn sm', onclick: () => go('char', m.ch, null) }, `${charName(m.ch)}の表`),
    officialLink(m, '公式フレーム表'));

  // Big numbers
  const stats = el('div', { class: 'stats' }, STAT_KEYS.map(([k, lab]) => {
    const raw = k === 'active' ? m.raw.active : m.raw[{ startup: 'startup', recovery: 'recovery', hit: 'hit_advantage', guard: 'guard_advantage', damage: 'damage' }[k]];
    const cell = renderCell(k, m);
    const shownRaw = raw && cell.textContent.replace(/^\+/, '') !== raw.replace(/\n/g, ' / ') ? raw : '';
    return el('div', { class: 'stat' }, el('div', { class: 'k' }, lab), el('div', { class: 'val' }, cell), shownRaw ? el('div', { class: 'raw' }, `公式表記：${shownRaw}`) : null);
  }));

  // Facts right under the numbers
  const facts = el('div', { class: 'facts' });
  const fact = (k, body) => facts.append(el('div', { class: 'fact' }, el('div', { class: 'k' }, k), body));
  const usage = usageClass(m);
  fact('出し方（コマンド表記から判定）', el('div', { class: 't' }, USAGE[usage]));
  if (m.inv && m.inv.length) fact('無敵・アーマー（備考から抽出）', el('ul', {}, m.inv.map((i) => el('li', {}, i.text + (i.cond ? `（条件：${i.cond}）` : '')))));
  if (m.raw.cancel) fact('キャンセル', el('div', { class: 't' }, m.raw.cancel));
  if (m.raw.attribute) fact('属性', el('div', { class: 't' }, m.raw.attribute));
  fact('全体フレーム', el('div', { class: 't' }, renderCell('total', m), m.total && m.total.src !== 'official' ? `　計算式：${m.total.formula}` : ''));
  if (m.f.landing && m.f.landing.k === 'num') fact('着地後硬直', el('div', { class: 't' }, `${m.f.landing.v[0]}F`));
  if (m.act.iv && m.act.iv.length > 1) fact('持続の区間', el('div', { class: 't' }, m.act.iv.map(([a, b]) => `${a}-${b}F`).join('、') + `（攻撃判定 ${m.act.dur}F）`));
  if (m.act.unverified) fact('持続の内訳', el('div', { class: 't' }, '未取得：公式の持続ポップアップを取得できていません。'));
  if (m.raw.notes) fact('備考', el('div', { class: 't' }, m.raw.notes));
  if (m.raw.combo_scaling) fact('コンボ補正値', el('div', { class: 't' }, m.raw.combo_scaling));

  // Official text, unchanged
  const rawRows = Object.entries(App.data.columns).filter(([k]) => k !== 'move').map(([k, lab]) =>
    el('tr', {}, el('th', { scope: 'row' }, lab), el('td', {}, m.raw[k] === '' || m.raw[k] === undefined ? el('span', { class: 'v blank' }, '（空欄）') : m.raw[k])));
  if (m.tips && m.tips.active && m.tips.active.length) rawRows.push(el('tr', {}, el('th', { scope: 'row' }, '持続の内訳（公式ポップアップ）'), el('td', {}, m.tips.active.join('\n'))));
  const rawTable = el('table', { class: 'kv' }, el('tbody', {}, rawRows));

  // Values used for search and calculation, with their source
  const used = el('table', { class: 'kv' }, el('tbody', {}, FIELDS.filter((f) => !['ch', 'name', 'any', 'cmd', 'notes', 'combo_scaling', 'active'].includes(f.key)).map((f) =>
    el('tr', {}, el('th', { scope: 'row' }, f.label, el('small', {}, SRC_LABEL[f.src])), el('td', {}, renderCell(f.key, m))))));

  // Previous / next move in the order the list was showing (so a character can be read through without closing).
  const order = Array.isArray(App.shown) && App.shown.includes(m.id) ? App.shown : (App.byChar[m.ch] || []).map((x) => x.id);
  const at = order.indexOf(m.id);
  const stepTo = (j) => { const nid = order[j]; if (nid) openDetail(nid, nav, { focus: j < at ? 'prev' : 'next' }); };
  const prevBtn = el('button', { type: 'button', class: 'btn', dataset: { step: 'prev' }, disabled: at <= 0, onclick: () => stepTo(at - 1) }, '‹ 前の技');
  const nextBtn = el('button', { type: 'button', class: 'btn', dataset: { step: 'next' }, disabled: at < 0 || at >= order.length - 1, onclick: () => stepTo(at + 1) }, '次の技 ›');
  const pos = el('span', { class: 'pos' }, at >= 0 ? `${at + 1} / ${order.length}` : '');
  const stepper = el('div', { class: 'dstep', role: 'group', 'aria-label': '前後の技' }, prevBtn, pos, nextBtn);
  dlg.addEventListener('keydown', (e) => {
    if (e.target.closest && e.target.closest('input, select, textarea')) return;
    if (e.key === 'ArrowLeft' && at > 0) { e.preventDefault(); stepTo(at - 1); }
    if (e.key === 'ArrowRight' && at >= 0 && at < order.length - 1) { e.preventDefault(); stepTo(at + 1); }
  });

  const ch = App.charById[m.ch];
  dlg.append(el('div', { class: 'dlg' },
    el('header', {},
      el('div', { class: 'dhead' },
        el('div', { class: 'meta' }, `${charName(m.ch)}・${m.cat}`),
        el('h2', { id: 'dtitle' }, m.name),
        renderCommand(m)),
      el('button', { type: 'button', class: 'close', 'aria-label': '詳細を閉じる', onclick: () => dlg.close() }, '×')),
    actions,
    el('div', { class: 'body' },
      stats,
      el('p', { class: 'note' }, 'ヒット・ガードは攻撃側から見た硬直差（＋は攻撃側が有利）。D＝ダウン。'),
      facts,
      el('details', { class: 'more' }, el('summary', {}, '公式表の原文（変更なし）'), rawTable),
      el('details', { class: 'more' }, el('summary', {}, '検索・計算に使う値と出典'), used),
      el('p', { class: 'srcline' }, `出典：${App.data.source}（${ch && ch.captured_at ? ch.captured_at.slice(0, 10) + ' 取得' : '取得日不明'}）　`, officialLink(m, m.url))),
    stepper));

  dlg.addEventListener('close', () => {
    dlg.remove();
    if (current === dlg) current = null;
    if (dlg._silent) return;
    if (Math.abs(window.scrollY - scrollY) > 2) window.scrollTo(0, scrollY);
    if (back && back.isConnected) back.focus({ preventScroll: true });
  });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  document.body.append(dlg);
  dlg.showModal();
  const f = opts.focus && dlg.querySelector(`[data-step="${opts.focus}"]:not([disabled])`);
  (f || dlg.querySelector('.close')).focus();
}
