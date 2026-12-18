// Integration tests on jsdom: pages render, conditions change results, URL state and back/forward work.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, tick, waitFor } from './dom-env.js';
import { b64encode, parseHash } from '../js/state.js';

const w = await startApp();
const d = w.document;
const count = () => Number(d.querySelector('.count').textContent.replace(/,/g, ''));
const go = async (h) => { w.location.hash = h; await tick(60); };
const text = () => d.getElementById('main').textContent;
const change = (elm, value) => { elm.value = value; elm.dispatchEvent(new w.Event('change', { bubbles: true })); };
const input = (elm, value) => { elm.value = value; elm.dispatchEvent(new w.Event('input', { bubbles: true })); };

test('navigation has the five main pages plus data notes', () => {
  const labels = [...d.querySelectorAll('#nav a')].map((a) => a.textContent);
  assert.deepEqual(labels, ['全技横断検索', 'キャラ別フレーム表', '技性能比較', '確定反撃検索', 'フレーム計算', 'データについて']);
});

test('search page starts with all moves and examples load conditions into the URL', async () => {
  assert.equal(count(), 2522);
  const ex = [...d.querySelectorAll('button.ex')].find((b) => b.textContent.startsWith('ガード硬直差'));
  ex.click();
  await tick(60);
  assert.equal(count(), 166);
  const st = parseHash(w.location.hash);
  assert.equal(st.page, 'search');
  assert.equal(st.state.q.items[0].field, 'guard');
  // rows are sorted by guard ascending: first visible row has -12
  const firstGuard = d.querySelector('.grid tbody tr:not(.spacer) td.c-guard').textContent;
  assert.equal(firstGuard, '-12');
});

test('editing a condition value updates results', async () => {
  const inputs = d.querySelectorAll('.cond input.num');
  input(inputs[0], '-10');
  await tick(30);
  assert.ok(count() < 166 && count() > 0);
  input(inputs[0], '-12');
  await tick(30);
  assert.equal(count(), 166);
});

test('adding a condition through the selector, NOT and OR groups', async () => {
  const add = d.querySelector('.group.root .addsel');
  change(add, 'cat');
  await tick(30);
  const cb = [...d.querySelectorAll('.cond .chip')].find((l) => l.textContent === '通常技').querySelector('input');
  cb.checked = true; cb.dispatchEvent(new w.Event('change'));
  await tick(30);
  const normals = count();
  assert.ok(normals > 0 && normals < 166);
  // NOT on the category condition: the rest of the 166
  const notCb = [...d.querySelectorAll('.cond')].at(-1).querySelector('.notchip input');
  notCb.checked = true; notCb.dispatchEvent(new w.Event('change'));
  await tick(30);
  assert.equal(count(), 166 - normals);
  // switch the root group to OR
  const opSel = d.querySelector('.group.root .ghead select');
  change(opSel, 'or');
  await tick(30);
  assert.ok(count() > 166);
});

test('clearing all conditions restores every move', async () => {
  [...d.querySelectorAll('.toolbar button')].find((b) => b.textContent === '条件をすべて解除').click();
  await tick(60);
  assert.equal(count(), 2522);
});

test('URL state renders the same results and back/forward works', async () => {
  const q = { type: 'group', op: 'and', items: [{ field: 'startup', op: 'le', a: '4', b: '', mode: 'single', ann: false }] };
  await go('#/search?s=' + b64encode({ q, sort: [{ field: 'startup', dir: 'asc' }] }));
  const n4 = count();
  assert.ok(n4 > 0);
  await go('#/char/ryu');
  assert.match(text(), /リュウ/);
  w.history.back();
  await tick(80);
  assert.equal(count(), n4, 'back returns to the same search');
});

test('sort by clicking a header, then shift-click adds a second key', async () => {
  const th = [...d.querySelectorAll('.grid thead th')].find((x) => x.textContent.startsWith('ダメ'));
  th.dispatchEvent(new w.MouseEvent('click', { bubbles: true, shiftKey: true }));
  await tick(30);
  const st = parseHash(w.location.hash).state;
  assert.deepEqual(st.sort.map((s) => s.field), ['startup', 'damage']);
});

test('grouping by character inserts group rows', async () => {
  const sel = d.querySelector('select[aria-label="グループ化"]');
  change(sel, 'ch');
  await tick(30);
  assert.ok(d.querySelectorAll('.grid tr.grp').length > 0);
});

test('move detail dialog shows the official text and source link', async () => {
  d.querySelector('.grid .mvbtn').click();
  await tick(20);
  const dlg = d.querySelector('dialog.detail');
  assert.equal(dlg.open, true);
  assert.match(dlg.textContent, /公式表記（原文）/);
  assert.ok(dlg.querySelector('a.srclink').href.startsWith('https://www.streetfighter.com/6/ja-jp/character/'));
  dlg.close();
});

test('character page: all moves, category filter, text filter, tifa unpublished', async () => {
  await go('#/char/ken');
  const c = () => Number(d.querySelector('.toolbar strong').textContent);
  assert.equal(c(), 76);
  const sp = [...d.querySelectorAll('.toolbar .chip')].find((l) => l.textContent === '必殺技').querySelector('input');
  sp.checked = true; sp.dispatchEvent(new w.Event('change'));
  await tick(30);
  assert.ok(c() > 0 && c() < 76);
  input(d.querySelector('.toolbar input[type=search]'), '波動拳');
  await tick(30);
  assert.equal(c(), 4, '弱・中・強・OD 波動拳');
  await go('#/char/tifa');
  assert.match(text(), /フレームデータ未公開/);
});

test('compare page highlights max and min and shows differences to a base move', async () => {
  const ids = ['ken:classic:r2', 'ryu:classic:r2', 'luke:classic:r2'];
  await go('#/compare?s=' + b64encode({ ids, fields: ['startup', 'guard', 'damage'] }));
  const heads = d.querySelectorAll('.cmpgrid thead th');
  assert.equal(heads.length, 1 + 3 + 1);
  [...d.querySelectorAll('.cmpgrid button')].find((b) => b.textContent === '基準にする').click();
  await tick(20);
  assert.ok(d.querySelectorAll('.cmpgrid .diff').length > 0);
});

test('punish page: every candidate starts up within the window', async () => {
  const st = { opp: 'ken', mv: 'ken:classic:r13', me: 'ryu', how: 'only', cats: ['通常技', '特殊技', '必殺技', 'スーパーアーツ', '通常投げ'] };
  await go('#/punish?s=' + b64encode(st));
  assert.match(text(), /発生 10F 以下/);
  const rows = [...d.querySelectorAll('.grid tbody tr')];
  assert.ok(rows.length > 0);
  for (const r of rows) assert.ok(Number(r.children[2].textContent) <= 10);
  assert.match(text(), /フレーム上の反撃候補/);
});

test('calculator: string gap with a manual advantage', async () => {
  const st = { aSide: 'manual', aAdv: '2', bSt: '5', dCh: 'ken' };
  await go('#/calc?s=' + b64encode(st));
  assert.match(text(), /隙間 2F/);
  assert.match(text(), /隙間 = 次の技の発生\(5\) − 硬直差\(\+2\) − 1 = 2F/);
});
