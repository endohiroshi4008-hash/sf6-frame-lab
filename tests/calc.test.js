import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { punishCandidates, stringGap, interruptResult, meatyAdvantage, okizeme, pickValue } from '../js/calc.js';
import { b64encode, b64decode, parseHash, buildHash } from '../js/state.js';

const data = JSON.parse(readFileSync(new URL('../data/sf6.json', import.meta.url), 'utf8'));
const M = data.moves;

test('punish candidates: startup <= -advantage, boundary included', () => {
  const ryu = M.filter((m) => m.ch === 'ryu');
  const r = punishCandidates(-10, ryu);
  assert.equal(r.window, 10);
  assert.ok(r.list.length > 0);
  for (const c of r.list) {
    assert.ok(c.startup <= 10);
    assert.equal(c.spare, 10 - c.startup);
    assert.equal(c.move.f.startup.k, 'num');
    assert.equal(c.move.f.startup.a, false, '※ startups excluded by default');
  }
  const ref = ryu.filter((m) => /^\d+$/.test(m.raw.startup) && +m.raw.startup <= 10).length;
  assert.equal(r.list.length, ref);
  assert.ok(r.list.some((c) => c.startup === 10) || !ryu.some((m) => m.raw.startup === '10'), 'boundary 10F included');
  for (let i = 1; i < r.list.length; i++) assert.ok(r.list[i - 1].startup <= r.list[i].startup);
  assert.equal(punishCandidates(0, ryu).list.length, 0);
  assert.equal(punishCandidates(2, ryu).list.length, 0);
});

test('string gap and interrupt timing', () => {
  assert.equal(stringGap(2, 5).gap, 2);
  assert.equal(stringGap(2, 5).tight, false);
  assert.equal(stringGap(4, 4).tight, true, 'startup <= advantage connects');
  assert.equal(stringGap(3, 4).gap, 0);
  // gap 2: a 2F move beats, 3F trades, 4F loses
  assert.equal(interruptResult(2, 5, 2).result, 'defender');
  assert.equal(interruptResult(2, 5, 3).result, 'trade');
  assert.equal(interruptResult(2, 5, 4).result, 'attacker');
  // consistency: beats iff sD <= gap
  for (let adv = -5; adv <= 5; adv++) for (let sB = 1; sB <= 12; sB++) for (let sD = 1; sD <= 12; sD++) {
    const g = stringGap(adv, sB);
    const r = interruptResult(adv, sB, sD).result;
    if (!g.tight) {
      assert.equal(r === 'defender', sD <= g.gap);
      assert.equal(r === 'trade', sD === g.gap + 1);
    }
  }
});

test('meaty advantage', () => {
  assert.equal(meatyAdvantage(-1, 4, 6, 1).adv, -1);
  assert.equal(meatyAdvantage(-1, 4, 6, 3).adv, 1);
  assert.equal(meatyAdvantage(-1, 4, 6, 4).ok, false);
});

test('okizeme timing', () => {
  // knockdown +30, no whiff, move active 5-7: wakes on 31 -> too early (active ends on 7)
  assert.equal(okizeme(30, 0, 5, 7).status, 'early');
  // whiff 24 frames: active 29-31 covers 31 -> third active frame
  const r = okizeme(30, 24, 5, 7);
  assert.equal(r.status, 'meaty');
  assert.equal(r.k, 3);
  assert.equal(okizeme(30, 27, 5, 7).status, 'late');
});

test('pickValue', () => {
  assert.equal(pickValue({ k: 'num', v: [-3], a: false }).value, -3);
  assert.equal(pickValue({ k: 'range', v: [-6, 5], a: false }), null);
  assert.equal(pickValue({ k: 'range', v: [-6, 5], a: false }, 'min').value, -6);
  assert.equal(pickValue({ k: 'range', v: [-6, 5], a: false }, 'max').value, 5);
  assert.equal(pickValue({ k: 'kd', v: [], a: false }, 'min'), null);
});

test('URL state round trip, including Japanese text', () => {
  const st = { q: { type: 'group', op: 'or', not: true, items: [{ field: 'notes', op: 'contains', a: '完全無敵' }] }, sort: [{ field: 'startup', dir: 'desc' }] };
  assert.deepEqual(b64decode(b64encode(st)), st);
  const h = buildHash('char', 'gouki_akuma', st);
  const p = parseHash(h);
  assert.equal(p.page, 'char');
  assert.equal(p.arg, 'gouki_akuma');
  assert.deepEqual(p.state, st);
  assert.equal(parseHash('#/search?s=%%%').state, null, 'broken state is ignored');
  assert.equal(parseHash('').page, 'search');
});
