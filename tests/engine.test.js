import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evalNum, evalText, evalSet, evalNode, filterMoves, sortMoves, groupMoves, and3, or3, not3, T, F, U, newCond } from '../js/engine.js';
import { FIELD } from '../js/fields.js';

const data = JSON.parse(readFileSync(new URL('../data/sf6.json', import.meta.url), 'utf8'));
const M = data.moves;
const byId = Object.fromEntries(M.map((m) => [m.id, m]));
const q = (...items) => ({ type: 'group', op: 'and', items });
const num = (field, op, a, b, extra = {}) => ({ field, op, a: String(a), b: b === undefined ? '' : String(b), mode: 'single', ann: false, ...extra });

test('Kleene logic', () => {
  assert.equal(and3([T, T]), T);
  assert.equal(and3([T, U]), U);
  assert.equal(and3([F, U]), F);
  assert.equal(or3([F, U]), U);
  assert.equal(or3([T, U]), T);
  assert.equal(or3([F, F]), F);
  assert.equal(not3(U), U);
  assert.equal(not3(T), F);
});

test('numeric operators and boundaries', () => {
  const v = { k: 'num', v: [-9], a: false };
  assert.equal(evalNum(num('guard', 'eq', -9), v), T);
  assert.equal(evalNum(num('guard', 'ne', -9), v), F);
  assert.equal(evalNum(num('guard', 'ge', -9), v), T);
  assert.equal(evalNum(num('guard', 'gt', -9), v), F);
  assert.equal(evalNum(num('guard', 'le', -9), v), T);
  assert.equal(evalNum(num('guard', 'lt', -9), v), F);
  assert.equal(evalNum(num('guard', 'between', -12, -9), v), T);
  assert.equal(evalNum(num('guard', 'between', -9, -12), v), T, 'reversed bounds');
  assert.equal(evalNum(num('guard', 'between', -12, -10), v), F);
  assert.equal(evalNum(num('guard', 'outside', -12, -9), v), F);
  assert.equal(evalNum(num('guard', 'outside', -12, -10), v), T);
  assert.equal(evalNum(num('guard', 'ge', '-3'), { k: 'num', v: [-3], a: false }), T);
  assert.equal(evalNum(num('guard', 'ge', '－3'), { k: 'num', v: [-3], a: false }), T, 'full-width minus');
});

test('missing data never matches, not even under negation', () => {
  for (const k of ['blank', 'dash', 'kd', 'text', 'none', 'unverified']) {
    const v = { k, v: [], a: false };
    assert.equal(evalNum(num('guard', 'ne', 0), v), U, k);
    assert.equal(evalNum(num('guard', 'outside', -1, 1), v), U, k);
    assert.equal(evalNum(num('guard', 'eq', 0), v), U, k);
  }
  // A blank guard value must not appear in NOT(guard >= -3)
  const blankRow = M.find((m) => m.f.guard.k === 'blank');
  const notQ = { type: 'group', op: 'and', not: true, items: [num('guard', 'ge', -3)] };
  assert.notEqual(evalNode(notQ, blankRow), T);
  // zero is a value, blank is not
  const zero = M.filter((m) => m.f.guard.k === 'num' && !m.f.guard.a && m.f.guard.v[0] === 0);
  assert.ok(zero.length > 0);
  assert.equal(filterMoves(M, q(num('guard', 'eq', 0))).length, zero.length);
});

test('annotated (※) values need the option', () => {
  const v = { k: 'num', v: [-3], a: true };
  assert.equal(evalNum(num('guard', 'eq', -3), v), U);
  assert.equal(evalNum(num('guard', 'eq', -3, undefined, { ann: true }), v), T);
});

test('ranges and multiple values follow the chosen mode', () => {
  const r = { k: 'range', v: [-6, 5], a: false };
  assert.equal(evalNum(num('guard', 'ge', 0), r), U, 'single mode ignores ranges');
  assert.equal(evalNum(num('guard', 'ge', 0, undefined, { mode: 'any' }), r), T);
  assert.equal(evalNum(num('guard', 'ge', 0, undefined, { mode: 'all' }), r), F);
  assert.equal(evalNum(num('guard', 'ge', -6, undefined, { mode: 'all' }), r), T);
  assert.equal(evalNum(num('guard', 'le', -6, undefined, { mode: 'min' }), r), T);
  assert.equal(evalNum(num('guard', 'ge', 5, undefined, { mode: 'max' }), r), T);
  assert.equal(evalNum(num('guard', 'eq', 2, undefined, { mode: 'any' }), r), T, 'integer inside range');
  const multi = { k: 'multi', v: [-60, -93], a: true };
  assert.equal(evalNum(num('guard', 'eq', -93, undefined, { mode: 'any', ann: true }), multi), T);
  assert.equal(evalNum(num('guard', 'eq', -93, undefined, { mode: 'any' }), multi), U, '※ still needed');
  assert.equal(evalNum(num('guard', 'le', -60, undefined, { mode: 'all', ann: true }), multi), T);
});

test('value-state operator', () => {
  assert.equal(evalNum({ op: 'is', kinds: ['kd'] }, { k: 'kd', v: [], a: false }), T);
  assert.equal(evalNum({ op: 'is', kinds: ['blank'] }, { k: 'kd', v: [], a: false }), F);
  assert.equal(evalNum({ op: 'is', kinds: ['ann'] }, { k: 'num', v: [1], a: true }), T);
});

test('README reference count: guard -12..-9 plain integers = 166', () => {
  const r = filterMoves(M, q(num('guard', 'between', -12, -9)));
  assert.equal(r.length, 166);
  // independent re-count from raw strings
  const ref = M.filter((m) => /^-?\d+$/.test(m.raw.guard_advantage) && +m.raw.guard_advantage >= -12 && +m.raw.guard_advantage <= -9);
  assert.equal(r.length, ref.length);
});

test('every numeric query agrees with a re-count from the raw strings', () => {
  const pairs = [['startup', 'startup'], ['hit', 'hit_advantage'], ['guard', 'guard_advantage'], ['damage', 'damage'],
    ['dgh', 'drive_gain_hit'], ['dlg', 'drive_loss_guard'], ['dlp', 'drive_loss_punish'], ['sa', 'sa_gain']];
  for (const [field, col] of pairs) {
    for (const [a, b] of [[-100000, 100000], [-5, 5], [0, 0], [4, 6], [1000, 3000]]) {
      const r = filterMoves(M, q(num(field, 'between', a, b))).length;
      const ref = M.filter((m) => /^-?\d+$/.test(m.raw[col]) && +m.raw[col] >= a && +m.raw[col] <= b).length;
      assert.equal(r, ref, `${field} ${a}..${b}`);
    }
  }
});

test('AND / OR / NOT on real data', () => {
  const s46 = num('startup', 'between', 4, 6);
  const g3 = num('guard', 'ge', -3);
  const and = filterMoves(M, q(s46, g3));
  const ref = M.filter((m) => /^\d+$/.test(m.raw.startup) && +m.raw.startup >= 4 && +m.raw.startup <= 6 &&
    /^-?\d+$/.test(m.raw.guard_advantage) && +m.raw.guard_advantage >= -3);
  assert.equal(and.length, ref.length);
  const or = filterMoves(M, { type: 'group', op: 'or', items: [s46, g3] });
  const a = new Set(filterMoves(M, q(s46)).map((m) => m.id));
  const b = new Set(filterMoves(M, q(g3)).map((m) => m.id));
  assert.equal(or.length, new Set([...a, ...b]).size);
  const notS46 = filterMoves(M, q({ ...s46, not: true }));
  const numericStartup = M.filter((m) => m.f.startup.k === 'num' && !m.f.startup.a).length;
  assert.equal(notS46.length, numericStartup - a.size, 'NOT keeps only rows with a known startup');
  // nested group: ken OR ryu, AND startup 4-6
  const nested = q({ type: 'group', op: 'or', items: [{ field: 'ch', op: 'any', vals: ['ken'] }, { field: 'ch', op: 'any', vals: ['ryu'] }] }, s46);
  assert.ok(filterMoves(M, nested).every((m) => ['ken', 'ryu'].includes(m.ch) && m.f.startup.v[0] <= 6));
});

test('text and set conditions', () => {
  assert.equal(evalText({ op: 'contains', a: '弾' }, '上・弾'), T);
  assert.equal(evalText({ op: 'ncontains', a: '弾' }, '上'), T);
  assert.equal(evalText({ op: 'eq', a: 'ｱ' }, 'ア'), T, 'NFKC');
  assert.equal(evalText({ op: 'contains', a: '' }, 'x'), T, 'empty condition ignored');
  assert.equal(evalSet({ op: 'any', vals: ['弾', '下'] }, ['上', '弾']), T);
  assert.equal(evalSet({ op: 'all', vals: ['弾', '下'] }, ['上', '弾']), F);
  assert.equal(evalSet({ op: 'none', vals: ['投'] }, ['上']), T);
  const projectile = filterMoves(M, q({ field: 'attr', op: 'any', vals: ['弾'] }));
  assert.equal(projectile.length, M.filter((m) => m.raw.attribute.replace('空弾', '').includes('弾')).length);
});

test('category exclusion and character filter', () => {
  const r = filterMoves(M, q({ field: 'cat', op: 'none', vals: ['共通システム'] }));
  assert.equal(r.length, M.length - M.filter((m) => m.cat === '共通システム').length);
  const two = filterMoves(M, q({ field: 'ch', op: 'any', vals: ['ken', 'ryu'] }, { field: 'name', op: 'prefix', a: 'しゃがみ中K' }));
  assert.deepEqual(two.map((m) => m.ch).sort(), ['ken', 'ryu']);
});

test('sorting: numeric, negatives, missing last, multi-key', () => {
  const rows = filterMoves(M, q({ field: 'ch', op: 'any', vals: ['ken'] }));
  const asc = sortMoves(rows, [{ field: 'guard', dir: 'asc' }]);
  const vals = asc.map((m) => (m.f.guard.k === 'num' ? m.f.guard.v[0] : null));
  const firstNull = vals.indexOf(null);
  const nums = firstNull === -1 ? vals : vals.slice(0, firstNull);
  for (let i = 1; i < nums.length; i++) assert.ok(nums[i - 1] <= nums[i], 'ascending');
  assert.ok(vals.slice(nums.length).every((v) => v === null), 'non-numeric at the end');
  const desc = sortMoves(rows, [{ field: 'guard', dir: 'desc' }]);
  const dv = desc.map((m) => (m.f.guard.k === 'num' ? m.f.guard.v[0] : null)).filter((v) => v !== null);
  for (let i = 1; i < dv.length; i++) assert.ok(dv[i - 1] >= dv[i], 'descending');
  assert.equal(desc[desc.length - 1].f.guard.k === 'num', false, 'missing values last in desc too');
  const multi = sortMoves(rows, [{ field: 'startup', dir: 'asc' }, { field: 'damage', dir: 'desc' }]);
  for (let i = 1; i < multi.length; i++) {
    const a = multi[i - 1], b = multi[i];
    if (a.f.startup.k === 'num' && b.f.startup.k === 'num' && a.f.startup.v[0] === b.f.startup.v[0] && a.f.damage.k === 'num' && b.f.damage.k === 'num') {
      assert.ok(a.f.damage.v[0] >= b.f.damage.v[0], 'secondary key');
    }
  }
});

test('grouping keeps every row', () => {
  const g = groupMoves(M, 'ch');
  assert.equal(g.reduce((s, x) => s + x.moves.length, 0), M.length);
  assert.equal(g.length, 32);
});

test('known rows parse as the official text says', () => {
  const kenCrHK = M.find((m) => m.ch === 'ken' && m.name.startsWith('しゃがみ強K'));
  assert.equal(kenCrHK.raw.guard_advantage, '-10');
  assert.equal(kenCrHK.f.hit.k, 'kd', 'D is knockdown, not 0');
  assert.equal(kenCrHK.f.recovery.k, 'num');
  assert.equal(kenCrHK.f.recovery.a, true, '※24 is annotated');
  const odShoryu = M.find((m) => m.ch === 'ken' && m.name === 'OD 昇龍拳');
  assert.equal(odShoryu.raw.active, '6-39');
  assert.equal(odShoryu.act.dur, 20, 'detailed intervals sum to 20F, not 34');
  const jinrai = byId['ken:classic:r22'];
  assert.equal(jinrai.total.v, 45);
  assert.equal(jinrai.total.src, 'official');
  for (const id of ['ingrid:classic:r7', 'yasmine:classic:r4']) {
    assert.equal(FIELD.act_dur.get(byId[id]).k, 'unverified');
  }
});

test('computed total = last active frame + recovery', () => {
  const jab = byId['ken:classic:r2'];
  assert.equal(jab.total.src, 'computed');
  assert.equal(jab.total.v, 6 + 7);
  for (const m of M) {
    if (m.total && m.total.src === 'computed') {
      assert.equal(m.f.startup.k, 'num');
      assert.equal(m.act.iv[0][0], m.f.startup.v[0]);
      assert.equal(m.total.v, m.act.last + m.f.recovery.v[0]);
    }
  }
});

test('newCond defaults', () => {
  assert.equal(newCond('guard').mode, 'single');
  assert.equal(newCond('notes').op, 'contains');
  assert.equal(newCond('attr').op, 'any');
});
