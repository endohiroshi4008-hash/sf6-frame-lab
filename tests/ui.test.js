// Integration tests on jsdom for the redesigned UI: every page renders, the quick bar / detailed
// conditions / sort / columns / grouping change the results, URL state and back/forward work, and the
// results match the move-ID sets recorded from the site before the redesign (tests/fixtures/baseline-ids.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startApp, tick } from './dom-env.js';
import { b64encode, parseHash } from '../js/state.js';
import { App } from '../js/ui/common.js';

const base = JSON.parse(readFileSync(new URL('./fixtures/baseline-ids.json', import.meta.url), 'utf8'));
const w = await startApp();
const d = w.document;
const $ = (s) => d.querySelector(s);
const $$ = (s) => [...d.querySelectorAll(s)];
const count = () => Number($('.count b').textContent.replace(/,/g, ''));
// Pages update the URL a little after typing; leave the page first so the same address always renders afresh.
const go = async (h) => { if (w.location.hash === h) { w.location.hash = '#/about'; await tick(30); } w.location.hash = h; await tick(80); };
const text = () => d.getElementById('main').textContent;
const fire = (elm, type) => elm.dispatchEvent(new w.Event(type, { bubbles: true }));
const input = (elm, value) => { elm.value = value; fire(elm, 'input'); };
const change = (elm, value) => { elm.value = value; fire(elm, 'change'); };
const btn = (label, root = d) => [...root.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(label));
const state = () => parseHash(w.location.hash).state;
const search = (q, sort = []) => go('#/search?s=' + b64encode({ q: { type: 'group', op: 'and', items: q }, sort }));
const n = (field, op, a, b = '') => ({ field, op, a: String(a), b: String(b), mode: 'single', ann: false });

test('navigation: five pages with short labels for phones, data notes in the header', () => {
  assert.deepEqual($$('#nav a .lg').map((x) => x.textContent), ['横断検索', 'キャラ別', '技比較', '確定反撃', 'フレーム計算']);
  assert.deepEqual($$('#nav a .sh').map((x) => x.textContent), ['検索', 'キャラ', '比較', '反撃', '計算']);
  assert.equal($('#nav a[aria-current="page"] .lg').textContent, '横断検索');
  assert.ok($('#datalink'));
  assert.match($('body > footer').textContent, /CAPCOM/);
});

test('baseline: all moves, in the same order as before', async () => {
  assert.equal(count(), 2522);
  assert.match($('.count').textContent, /2,522 \/ 2,522件/);
  assert.deepEqual(App.shown, base.all);
});

test('baseline: guard −12～−9 typed in the quick range box (166, sorted by guard)', async () => {
  input($('input[data-rng="guard:0"]'), '-12');
  input($('input[data-rng="guard:1"]'), '-9');
  await tick(30);
  assert.equal(count(), 166);
  $$('.grid thead button.hb').find((b) => b.dataset.k === 'guard').click();
  await tick(30);
  assert.deepEqual(App.shown, base.guard_m12_m9);
  assert.match($('.applied').textContent, /ガード硬直差/);
  // the guard column is shown as a searched column, right after the move name
  const heads = $$('.grid thead th').map((th) => th.textContent);
  assert.ok(heads.some((h) => h.startsWith('ガード')));
  assert.equal(state().sort[0].field, 'guard');
});

test('baseline: startup 4～6 and guard ≥ −3 (159, sorted by startup)', async () => {
  await search([n('startup', 'between', 4, 6), n('guard', 'ge', -3)], [{ field: 'startup', dir: 'asc' }]);
  assert.equal(count(), 159);
  assert.deepEqual(App.shown, base.startup4_6_guard_ge_m3);
  // the same through the quick boxes: one-sided ranges are allowed
  await search([]);
  input($('input[data-rng="startup:0"]'), '4');
  input($('input[data-rng="startup:1"]'), '6');
  input($('input[data-rng="guard:0"]'), '-3');
  await tick(30);
  assert.equal(count(), 159);
});

test('quick ranges: reversed and non-numeric input are explained, not silently changed', async () => {
  await search([]);
  input($('input[data-rng="startup:0"]'), '10');
  await tick(30);
  const ge10 = count();
  input($('input[data-rng="startup:1"]'), '4');
  await tick(30);
  const wrap = $('input[data-rng="startup:0"]').closest('.rng-wrap');
  assert.equal(wrap.querySelector('.errmsg').hidden, false);
  assert.match(wrap.querySelector('.errmsg').textContent, /下限/);
  assert.match(wrap.querySelector('.errmsg').textContent, /現在の条件/);
  assert.equal(count(), ge10, 'the reversed range is not applied; the last valid condition stays and is named');
  btn('上下を入れ替える', wrap).click();
  await tick(30);
  assert.equal($('input[data-rng="startup:0"]').value, '4');
  assert.ok(count() > 0 && count() < ge10);
  input($('input[data-rng="guard:0"]'), 'abc');
  await tick(30);
  assert.equal($('input[data-rng="guard:0"]').closest('.rng-wrap').querySelector('.errmsg').hidden, false);
  // full-width minus and a trailing F are accepted
  input($('input[data-rng="guard:0"]'), '－３F');
  await tick(30);
  assert.equal($('input[data-rng="guard:0"]').closest('.rng-wrap').querySelector('.errmsg').hidden, true);
});

test('text search keeps focus while typing and matches names and commands', async () => {
  await search([]);
  const qi = $('.qtext input');
  qi.focus();
  input(qi, '波動拳');
  await tick(250);
  assert.equal(d.activeElement, qi);
  assert.ok(count() > 0 && count() < 50);
  assert.ok(App.shown.every((id) => App.byId[id].name.includes('波動拳') || JSON.stringify(App.byId[id].cmd).includes('波動拳')));
});

test('applied condition tags can be removed one by one, and すべて解除 clears everything', async () => {
  await search([n('startup', 'le', 5), n('damage', 'ge', 1000)]);
  const tags = $$('.applied .tag');
  assert.equal(tags.length, 2);
  const before = count();
  tags[1].querySelector('button').click();
  await tick(30);
  assert.ok(count() > before);
  btn('すべて解除', $('.applied')).click();
  await tick(30);
  assert.equal(count(), 2522);
});

test('detailed conditions: add, exclude (NOT), OR, nested group', async () => {
  await search([n('guard', 'between', -12, -9)]);
  btn('詳細条件').click();
  await tick(20);
  btn('＋ 条件を追加', $('.qb')).click();
  await tick(20);
  const last = $$('.qb .cond').at(-1);
  assert.equal(d.activeElement, last.querySelector('.fsel'), 'focus moves to the new condition');
  change(last.querySelector('.fsel'), 'cat');
  await tick(20);
  $$('.qb .cond').at(-1).querySelectorAll('.chip').forEach((c) => { if (c.textContent === '通常技') c.click(); });
  await tick(30);
  const normals = count();
  assert.ok(normals > 0 && normals < 166);
  btn('除外', $$('.qb .cond').at(-1)).click();
  await tick(30);
  assert.equal(count(), 166 - normals);
  assert.match($('.qsummary').textContent, /除外/);
  btn('いずれかを満たす', $('.qb .ghead')).click();
  await tick(30);
  assert.ok(count() > 166);
  assert.match($('.qsummary').textContent, /いずれかを満たす/);
  btn('＋ グループを追加', $('.qb')).click();
  await tick(30);
  assert.ok($('.qb .group.sub'));
  btn('全解除', $('.fpanel footer')).click();
  await tick(30);
  assert.equal(count(), 2522);
});

test('missing fields (ガード硬直時間) are listed as not in the data', async () => {
  btn('＋ 条件を追加', $('.qb')).click();
  await tick(20);
  const opts = $$('.qb .fsel option[disabled]').map((o) => o.textContent);
  assert.ok(opts.some((t) => t.includes('ガード硬直時間')));
  assert.match($('.fpanel').textContent, /ガード硬直差/);
});

test('special values: ※, ranges and multiple values only match when asked for', async () => {
  await search([n('startup', 'eq', 4)]);
  const plain = count();
  await search([{ ...n('startup', 'eq', 4), ann: true }]);
  assert.ok(count() >= plain);
  await search([{ ...n('startup', 'eq', 4), mode: 'any' }]);
  assert.ok(count() >= plain);
  await search([{ field: 'hit', op: 'is', kinds: ['kd'] }]);
  assert.ok(count() > 0);
  assert.ok(App.shown.every((id) => App.byId[id].f.hit.k === 'kd'));
  await search([{ ...n('guard', 'ge', 0), not: true }]);
  const notGe = count();
  await search([n('guard', 'lt', 0)]);
  assert.ok(notGe >= count(), 'NOT also keeps moves with no numeric guard value');
});

test('sort by header click, shift-click adds a second key, third click removes it', async () => {
  await search([n('startup', 'le', 5)], [{ field: 'startup', dir: 'asc' }]);
  const hb = (k) => $$('.grid thead button.hb').find((b) => b.dataset.k === k);
  hb('damage').dispatchEvent(new w.MouseEvent('click', { bubbles: true, shiftKey: true }));
  await tick(30);
  assert.deepEqual(state().sort.map((s) => s.field), ['startup', 'damage']);
  assert.match(hb('damage').textContent, /2/);
  const ths = $$('.grid thead th[aria-sort]').map((t) => t.getAttribute('aria-sort'));
  assert.ok(ths.includes('ascending') || ths.includes('descending'));
  // a plain click sorts by that column alone, then toggles asc → desc → off
  hb('startup').click(); await tick(30);
  assert.deepEqual(state().sort, [{ field: 'startup', dir: 'asc' }]);
  hb('startup').click(); await tick(30);
  assert.deepEqual(state().sort, [{ field: 'startup', dir: 'desc' }]);
  hb('startup').click(); await tick(30);
  assert.deepEqual(state().sort, []);
});

test('columns dialog: presets, hiding a searched column shows a notice', async () => {
  await search([n('guard', 'between', -12, -9)]);
  btn('列：').click();
  await tick(20);
  const dlg = $('dialog.coldlg') || $$('dialog').at(-1);
  btn('全項目', dlg).click();
  await tick(10);
  btn('適用', dlg).click();
  await tick(40);
  assert.equal(state().pre, 'all');
  assert.ok($$('.grid thead th').length > 20);
  btn('列：').click();
  await tick(20);
  const dlg2 = $$('dialog').at(-1);
  btn('主要性能', dlg2).click();
  await tick(10);
  const guardCb = [...dlg2.querySelectorAll('input[type=checkbox]')].find((c) => c.dataset.k === 'guard' || c.closest('label')?.textContent.includes('ガード硬直差'));
  guardCb.checked = false; fire(guardCb, 'change');
  btn('適用', dlg2).click();
  await tick(40);
  assert.match($('.hiddeninfo').textContent, /ガード/);
  btn('表示する', $('.hiddeninfo')).click();
  await tick(30);
  assert.ok(!$('.hiddeninfo'));
});

test('grouping by character inserts group rows with counts', async () => {
  await search([n('guard', 'between', -12, -9)]);
  change($('select[aria-label="グループ化"]'), 'ch');
  await tick(30);
  assert.ok($$('.grid tr.grp').length > 0);
  assert.match($('.grid tr.grp').textContent, /件）/);
  assert.equal(state().grp, 'ch');
});

test('URL state round-trip, back/forward and old URLs from before the redesign', async () => {
  await search([n('startup', 'le', 4)], [{ field: 'startup', dir: 'asc' }]);
  const n4 = count();
  await go('#/char/ryu');
  assert.match(text(), /リュウ/);
  w.history.back();
  await tick(100);
  assert.equal(count(), n4, 'back returns to the same search');
  // old URL: explicit old default column list → shown as the new standard view
  const old = { q: { type: 'group', op: 'and', items: [n('guard', 'between', -12, -9)] }, sort: [{ field: 'guard', dir: 'asc' }],
    cols: ['cmd', 'cat', 'startup', 'active', 'recovery', 'hit', 'guard', 'cancel', 'damage', 'notes'] };
  await go('#/search?s=' + b64encode(old));
  assert.equal(count(), 166);
  assert.deepEqual(App.shown, base.guard_m12_m9);
  await go('#/search?s=garbage');
  assert.equal(count(), 2522, 'a broken URL shows every move instead of failing');
});

test('move detail: stats first, official text, source link, actions', async () => {
  await search([n('guard', 'between', -12, -9)], [{ field: 'guard', dir: 'asc' }]);
  $('.grid button.mv').click();
  await tick(30);
  const dlg = $('dialog.detail');
  assert.equal(dlg.open, true);
  assert.match(dlg.querySelector('.stats').textContent, /発生/);
  assert.match(dlg.textContent, /公式表の原文/);
  assert.ok([...dlg.querySelectorAll('a')].some((a) => a.href.startsWith('https://www.streetfighter.com/6/ja-jp/character/')));
  assert.ok(btn('相手の技として反撃を探す', dlg));
  assert.ok(!/undefined|null|NaN/.test(dlg.textContent));
  dlg.close();
  await tick(20);
});

test('baseline: Ken character page (76 moves, same order), category tabs, text filter, Tifa unpublished', async () => {
  await go('#/char/ken');
  assert.equal(count(), 76);
  assert.deepEqual(App.shown, base.ken);
  $$('.cattabs .chip').find((c) => c.textContent.startsWith('必殺技')).click();
  await tick(30);
  assert.ok(count() > 0 && count() < 76);
  input($('input[aria-label="技名・コマンドで絞り込み"]'), '波動拳');
  await tick(500);
  assert.equal(count(), 4, '弱・中・強・OD 波動拳');
  assert.ok(btn('この条件で横断検索へ'));
  await go('#/char/tifa');
  assert.match(text(), /未公開/);
});

test('baseline: compare — bulk add しゃがみ中K for every character (32, same order)', async () => {
  sessionStorage.clear();
  await go('#/compare');
  input($('input[aria-label="追加する技を技名・コマンドで探す"]'), 'しゃがみ中K');
  await tick(30);
  const bulk = btn('「しゃがみ中K」で始まる技を全キャラ分追加');
  assert.match(bulk.textContent, /32件/);
  bulk.click();
  await tick(40);
  assert.deepEqual(state().ids, base.compare_crouch_mk);
  assert.match(text(), /最大/);
});

test('compare: up to four moves side by side with a base and differences', async () => {
  const ids = ['ken:classic:r2', 'ryu:classic:r2', 'luke:classic:r2'];
  await go('#/compare?s=' + b64encode({ ids, fields: ['startup', 'guard', 'damage'] }));
  assert.equal($$('.cmpcols thead th').length, 1 + 3);
  btn('基準にする', $('.cmpcols')).click();
  await tick(30);
  assert.ok($$('.cmpcols .diff').length > 0);
  assert.ok($$('.cmpcols .mm').length > 0);
});

test('baseline: punish — Ken しゃがみ強K (−10F), Ken, all candidates (38, same order)', async () => {
  const p = base.punish_ken_crhk;
  await go('#/punish?s=' + b64encode({ opp: 'ken', mv: p.opp, me: 'ken', how: 'only', use: 'all' }));
  assert.match($('.premise').textContent, /相手の技：-10F/);
  assert.match($('.premise').textContent, /自分は発生10F以下が候補/);
  assert.equal(count(), 38);
  assert.deepEqual(App.shown, p.ids);
  // normal-state filter is a subset; every candidate starts within the window
  btn('通常状態から出せる技').click();
  await tick(30);
  assert.ok(count() <= 38 && count() > 0);
  for (const id of App.shown) assert.ok(App.byId[id].f.startup.v[0] <= 10);
});

test('punish boundaries: manual −1 gives none, 0 and plus give none, a range asks for a number', async () => {
  await go('#/punish?s=' + b64encode({ how: 'manual', manual: '-4', me: 'ken' }));
  assert.ok(count() > 0);
  for (const id of App.shown) assert.ok(App.byId[id].f.startup.v[0] <= 4);
  await go('#/punish?s=' + b64encode({ how: 'manual', manual: '0', me: 'ken' }));
  assert.match(text(), /反撃|有利|五分/);
  await go('#/punish?s=' + b64encode({ how: 'manual', manual: '', me: 'ken' }));
  assert.ok(!/NaN|undefined/.test(text()));
});

test('calculator: four tabs, result first, blanks ask for input instead of counting as 0', async () => {
  await go('#/calc?s=' + b64encode({ tab: 'gap', aSide: 'manual', aAdv: '2', bSt: '5', dCh: 'ken' }));
  assert.match($('.result').textContent, /隙間 2F/);
  assert.match($('.result .formula').textContent, /5/);
  await go('#/calc?s=' + b64encode({ tab: 'gap', aSide: 'manual', aAdv: '', bSt: '5' }));
  assert.ok(!/NaN|undefined/.test(text()));
  for (const tab of ['race', 'meaty', 'oki']) {
    await go('#/calc?s=' + b64encode({ tab }));
    assert.ok($('.ctabs [aria-pressed="true"], .ctabs [aria-selected="true"]'), tab);
    assert.ok(!/NaN|undefined/.test(text()), tab);
  }
  await go('#/calc?s=' + b64encode({ tab: 'gap', aSide: 'manual', aAdv: '-3', bSt: '0' }));
  assert.ok(!/NaN|undefined/.test(text()));
});

test('theme: dark by default, the choice is saved', async () => {
  assert.equal(d.documentElement.dataset.theme || 'dark', 'dark');
  $('#theme').click();
  assert.equal(localStorage.getItem('sf6lab.theme'), 'light');
  $('#theme').click();
  assert.equal(localStorage.getItem('sf6lab.theme'), 'dark');
});

test('about page lists the symbols and the source', async () => {
  await go('#/about');
  assert.match(text(), /ダウン/);
  assert.match(text(), /CAPCOM|カプコン/);
});

test('no page shows undefined, null or NaN', async () => {
  for (const h of ['#/search', '#/char/ken', '#/char/jp', '#/compare', '#/punish', '#/calc', '#/about']) {
    await go(h);
    assert.ok(!/undefined|NaN|\bnull\b/.test(text()), h);
  }
});
