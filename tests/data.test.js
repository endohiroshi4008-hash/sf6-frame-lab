// Tests for js/data.js (node:test). Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as D from '../js/data.js';

const data = JSON.parse(fs.readFileSync(new URL('../data/sf6.json', import.meta.url), 'utf8'));
const ix = D.buildIndex(data);
const find = (ch, name) => ix.byChar.get(ch).moves.find((m) => m.name === name);

test('every move is indexed and grouped exactly once', () => {
  assert.equal(ix.byId.size, 2522);
  let n = 0;
  for (const e of ix.byChar.values()) for (const g of e.groups.values()) n += g.moves.length;
  assert.equal(n, 2522);
});

test('normal grid covers 立ち/しゃがみ/ジャンプ × 6 buttons for every published character', () => {
  for (const c of ix.chars.filter((x) => x.available)) {
    const g = D.normalGrid(ix, c.id);
    for (const s of D.STANCES) for (const b of D.BUTTONS) assert.ok(g[s][b], `${c.id} ${s}${b}`);
  }
});

test('Tifa is not published and has no moves', () => {
  const t = ix.chars.find((c) => c.id === 'tifa');
  assert.equal(t.available, false);
  assert.equal(ix.byChar.get('tifa').moves.length, 0);
});

test('strength and OD versions share one group', () => {
  const m = find('ryu', '強 昇龍拳');
  const g = D.groupForMove(ix, m);
  assert.deepEqual(g.moves.map((x) => D.variantLabel(x._g)), ['弱', '中', '強', 'OD']);
  assert.equal(g.key, '昇龍拳');
});

test('hold versions are variants of the same normal', () => {
  const g = D.normalGrid(ix, 'marisa')['立ち']['強P'];
  assert.deepEqual(g.moves.map((x) => D.variantLabel(x._g)), ['通常', 'ホールド']);
});

test('search understands slang, numpad notation and commands', () => {
  const names = (q) => D.search(ix, 'ryu', q).map((m) => m.name);
  assert.deepEqual(names('中足'), ['しゃがみ中K（くるぶしキック）']);
  assert.deepEqual(names('2MK'), ['しゃがみ中K（くるぶしキック）']);
  assert.deepEqual(names('屈強K'), ['しゃがみ強K（回転足払い）']);
  assert.deepEqual(names('j強P'), ['ジャンプ強P（ストレート）']);
  assert.equal(names('大P')[0], '立ち強P（正拳突き）');
  assert.deepEqual(names('623HP'), ['強 昇龍拳']);
  assert.ok(names('236P').includes('中 波動拳'));
  assert.ok(names('昇龍').includes('OD 昇龍拳'));
  assert.deepEqual(names('存在しない技'), []);
});

test('punish: startup must be within the guard disadvantage', () => {
  const r = D.punishers(ix, 'ken', -4, { limit: 0 });
  assert.equal(r.window, 4);
  assert.ok(r.list.length > 0);
  for (const p of r.list) assert.ok(p.startup <= 4);
  assert.equal(D.punishers(ix, 'ken', -3).list.length, 0);
  assert.equal(D.punishers(ix, 'ken', 2).list.length, 0);
});

test('punish candidates exclude jump, follow-up and system moves', () => {
  const r = D.punishers(ix, 'ryu', -40, { limit: 0 });
  for (const p of r.list) {
    assert.notEqual(p.move._section, 'system');
    assert.ok(!/^ジャンプ/.test(p.move.name), p.move.name);
    assert.ok(!p.move.cmd.tok.some((t) => t[1] === '▶'), p.move.name);
  }
  // no-meter moves come before OD and SA
  const order = r.list.map((p) => ({ '': 0, OD: 1, SA: 2 })[p.meter]);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test('links after hit use startup <= advantage', () => {
  for (const p of D.linksAfter(ix, 'ryu', 5)) assert.ok(p.startup <= 5);
  assert.deepEqual(D.linksAfter(ix, 'ryu', 0), []);
});

test('matchup lists are consistent with the punish rule', () => {
  const mu = D.matchup(ix, 'ryu', 'ken');
  assert.equal(mu.myFast, 4);
  for (const x of mu.punishable) assert.ok(-x.guard >= 4 && x.best && x.best.startup <= -x.guard);
  for (const x of mu.safePlus) assert.ok(x.guard >= 1);
});

test('values never show undefined, null or NaN', () => {
  for (const m of data.moves) {
    for (const f of D.FIELDS) {
      const v = D.fieldValue(m, f.key);
      assert.ok(typeof v.text === 'string' && v.text.length > 0, `${m.id} ${f.key}`);
      assert.ok(!/undefined|null|NaN/.test(v.text), `${m.id} ${f.key}: ${v.text}`);
    }
  }
});

test('guard and hit values keep their sign and knockdown is shown as ダウン', () => {
  const m = find('ryu', '強 昇龍拳');
  assert.equal(D.fieldValue(m, 'guard').text, '-36');
  assert.equal(D.fieldValue(m, 'hit').text, 'ダウン');
  const k = find('ryu', '立ち強K（後ろ回し蹴り）');
  assert.equal(D.fieldValue(k, 'guard').text, '+3');
});

test('【】 prefixes become variants and same-looking versions get told apart', () => {
  const ken = D.groupForMove(ix, find('ken', '強 昇龍拳'));
  assert.ok(ken.moves.some((m) => D.variantLabel(m._g) === '奮迅脚'));
  for (const e of ix.byChar.values()) {
    for (const g of e.groups.values()) {
      const labels = g.moves.map((m) => D.variantLabel(m._g));
      assert.equal(new Set(labels).size, labels.length, `${e.char.id} ${g.key}: ${labels.join('/')}`);
    }
  }
});
