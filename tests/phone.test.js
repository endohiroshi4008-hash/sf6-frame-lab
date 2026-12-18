// Phone layout (375px wide) and the move detail's previous / next: the redesigned list keeps the same
// results and order as before (tests/fixtures/baseline-ids.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startApp, tick } from './dom-env.js';
import { b64encode, parseHash } from '../js/state.js';
import { App, Selection } from '../js/ui/common.js';

const base = JSON.parse(readFileSync(new URL('./fixtures/baseline-ids.json', import.meta.url), 'utf8'));
const w = await startApp();
const d = w.document;
const $ = (s) => d.querySelector(s);
const $$ = (s) => [...d.querySelectorAll(s)];
const go = async (h) => { if (w.location.hash === h) { w.location.hash = '#/about'; await tick(30); } w.location.hash = h; await tick(80); };
const btn = (label, root = d) => [...root.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(label));
const state = () => parseHash(w.location.hash).state;
const search = (q, sort = []) => go('#/search?s=' + b64encode({ q: { type: 'group', op: 'and', items: q }, sort }));
const n = (field, op, a, b = '') => ({ field, op, a: String(a), b: String(b), mode: 'single', ann: false });
const setWidth = (px) => Object.defineProperty(w, 'innerWidth', { value: px, configurable: true, writable: true });

test('detail: previous / next move follow the order on screen', async () => {
  await search([n('guard', 'between', -12, -9)], [{ field: 'guard', dir: 'asc' }]);
  $('.grid button.mv').click();
  await tick(30);
  let dlg = $('dialog.detail');
  assert.equal(dlg.querySelector('#dtitle').textContent, App.byId[base.guard_m12_m9[0]].name);
  assert.equal(dlg.querySelector('.dstep .pos').textContent, '1 / 166');
  assert.equal(dlg.querySelector('[data-step="prev"]').disabled, true);
  dlg.querySelector('[data-step="next"]').click();
  await tick(30);
  dlg = $('dialog.detail');
  assert.equal(dlg.querySelector('#dtitle').textContent, App.byId[base.guard_m12_m9[1]].name);
  assert.equal(dlg.querySelector('.dstep .pos').textContent, '2 / 166');
  assert.equal($$('dialog.detail').length, 1);
  dlg.close();
  await tick(20);
});

test('phones: aligned value columns, one-tap sort, select mode, same results', async () => {
  setWidth(375);
  await search([n('guard', 'between', -12, -9)], [{ field: 'guard', dir: 'asc' }]);
  assert.ok($('.lhead'), 'phone list head');
  assert.deepEqual($$('.lhead .lk').map((b) => b.dataset.k), ['startup', 'guard', 'hit']);
  assert.match($('.lhead .lname').textContent, /^166件/);
  assert.deepEqual(App.shown, base.guard_m12_m9);
  assert.ok($$('.mlist.v2 li .lv').length > 0);
  // The text box sits in the sticky bar together with 選択 and 表示.
  assert.ok($('.rbar .qtext input'));
  // One tap on a column head sorts by it.
  $$('.lhead .lk').find((b) => b.dataset.k === 'startup').click();
  await tick(30);
  assert.equal(state().sort[0].field, 'startup');
  assert.equal(App.shown.length, 166);
  // Select mode: a row's checkbox adds the move to the comparison.
  Selection.clear();
  btn('選択', $('.ptools')).click();
  await tick(20);
  const cb = $('.mlist.v2 li input[type=checkbox]');
  assert.ok(cb);
  cb.click();
  await tick(20);
  assert.equal(Selection.get().length, 1);
  assert.match(btn('比較', $('.ptools')).textContent, /1/);
  assert.ok(!btn('比較', $('.ptools')).classList.contains('gone'));
  btn('完了', $('.ptools')).click();
  await tick(20);
  assert.ok(!$('.mlist.v2 li input[type=checkbox]'));
  assert.ok(btn('比較', $('.ptools')).classList.contains('gone'), 'compare button only while selecting');
  Selection.clear();
});

test('phones: character page keeps 76 moves in order, switcher at the bottom', async () => {
  setWidth(375);
  await go('#/char/ken');
  assert.match($('.lhead .lname').textContent, /^76技/);
  assert.deepEqual(App.shown, base.ken);
  assert.ok($$('.charbar button').some((b) => /リュウ/.test(b.textContent)));
  // 390px and wider: damage as a fourth column.
  setWidth(390);
  await go('#/char/ryu');
  await go('#/char/ken');
  assert.deepEqual($$('.lhead .lk').map((b) => b.dataset.k), ['startup', 'guard', 'hit', 'damage']);
});

test('phones: the filter sheet is called 絞り込み and shows category chips directly', async () => {
  setWidth(375);
  await go('#/search');
  btn('絞り込み').click();
  await tick(20);
  assert.equal($('.fpanel h2').textContent, '絞り込み');
  const chip = $$('.fpanel .chips .chip').find((c) => c.textContent === '必殺技');
  assert.ok(chip);
  chip.click();
  await tick(450); // the address is updated a moment after a change
  assert.match(btn('結果を見る').textContent, /\d/);
  assert.ok(state().q.items.some((it) => it.field === 'cat'));
  btn('結果を見る').click();
  await tick(20);
});
