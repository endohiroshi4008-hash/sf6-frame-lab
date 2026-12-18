// Condition builder: groups (AND / OR, NOT) and conditions, edited in place.
import { FIELDS, FIELD, KIND_LABELS, CATEGORIES } from '../fields.js';
import { NUM_OPS, MULTI_MODES, TEXT_OPS, SET_OPS, newCond, countConds } from '../engine.js';
import { el, clear, acquiredChars, SRC_LABEL } from './common.js';

const FIELD_GROUPS = [
  ['基本', ['ch', 'cat', 'name', 'cmd', 'tag']],
  ['フレーム', ['startup', 'act_first', 'act_last', 'act_dur', 'act_count', 'active', 'recovery', 'landing', 'total', 'hit', 'guard']],
  ['ダメージ・ゲージ', ['damage', 'combo_scaling', 'sc_starter', 'sc_combo', 'sc_instant', 'sc_multiply', 'dgh', 'dlg', 'dlp', 'sa']],
  ['キャンセル・属性・無敵', ['cancel', 'attr', 'inv_type', 'inv_first', 'inv_last']],
  ['備考・全文', ['notes', 'any']],
];

function setOptions(field) {
  if (field === 'ch') return acquiredChars().map((c) => [c.id, c.name]);
  if (field === 'cat') return CATEGORIES.map((c) => [c, c]);
  return (FIELD[field].options || []).map((o) => [o, o]);
}

// onChange(structural:boolean) is called after the query object was mutated.
export function buildQueryEditor(root, query, onChange) {
  const host = el('div', { class: 'qb' });
  function rerender() { clear(host); host.append(groupEl(query, null)); }

  function fieldSelect(cond) {
    const s = el('select', { class: 'fsel', 'aria-label': '項目' });
    for (const [g, keys] of FIELD_GROUPS) {
      const og = el('optgroup', { label: g });
      for (const k of keys) og.append(el('option', { value: k, selected: cond.field === k }, FIELD[k].label));
      s.append(og);
    }
    s.addEventListener('change', () => {
      const fresh = newCond(s.value);
      for (const k of Object.keys(cond)) delete cond[k];
      Object.assign(cond, fresh);
      rerender(); onChange(true);
    });
    return s;
  }

  function numInputs(cond) {
    const op = el('select', { 'aria-label': '条件' });
    for (const [k, o] of Object.entries(NUM_OPS)) op.append(el('option', { value: k, selected: cond.op === k }, o.label));
    op.addEventListener('change', () => { cond.op = op.value; if (cond.op === 'is' && !cond.kinds) cond.kinds = []; rerender(); onChange(true); });
    const parts = [op];
    if (cond.op === 'is') {
      const box = el('span', { class: 'chips' });
      for (const [k, lab] of Object.entries(KIND_LABELS)) {
        const cb = el('input', { type: 'checkbox', checked: (cond.kinds || []).includes(k) });
        cb.addEventListener('change', () => {
          const s = new Set(cond.kinds || []); cb.checked ? s.add(k) : s.delete(k); cond.kinds = [...s]; onChange(false);
        });
        box.append(el('label', { class: 'chip' }, cb, lab));
      }
      parts.push(box);
      return parts;
    }
    const inA = el('input', { type: 'text', inputmode: 'numeric', value: cond.a ?? '', class: 'num', 'aria-label': '値', placeholder: '値' });
    inA.addEventListener('input', () => { cond.a = inA.value; onChange(false); });
    parts.push(inA);
    if (NUM_OPS[cond.op].arity === 2) {
      const inB = el('input', { type: 'text', inputmode: 'numeric', value: cond.b ?? '', class: 'num', 'aria-label': '値2', placeholder: '値' });
      inB.addEventListener('input', () => { cond.b = inB.value; onChange(false); });
      parts.push('～', inB);
    }
    const mode = el('select', { 'aria-label': '範囲・複数値の扱い', title: '範囲（例 -6～5）や複数の値（例 -60※-93）を持つ技の扱い' });
    for (const [k, lab] of Object.entries(MULTI_MODES)) mode.append(el('option', { value: k, selected: (cond.mode || 'single') === k }, lab));
    mode.addEventListener('change', () => { cond.mode = mode.value; onChange(false); });
    const ann = el('input', { type: 'checkbox', checked: !!cond.ann });
    ann.addEventListener('change', () => { cond.ann = ann.checked; onChange(false); });
    const opts = el('span', { class: 'opts' }, mode, el('label', { class: 'chip', title: '※付きの値（条件付き・備考参照）も判定に含める' }, ann, '※付きも含める'));
    if (cond.field === 'total') {
      const off = el('input', { type: 'checkbox', checked: cond.src === 'official' });
      off.addEventListener('change', () => { cond.src = off.checked ? 'official' : undefined; onChange(false); });
      opts.append(el('label', { class: 'chip', title: '公式の「全体」表記がある技だけを対象にする' }, off, '公式値のみ'));
    }
    parts.push(opts);
    return parts;
  }

  function textInputs(cond) {
    const op = el('select', { 'aria-label': '条件' });
    for (const [k, lab] of Object.entries(TEXT_OPS)) op.append(el('option', { value: k, selected: cond.op === k }, lab));
    op.addEventListener('change', () => { cond.op = op.value; onChange(false); });
    const inA = el('input', { type: 'search', value: cond.a ?? '', class: 'txt', 'aria-label': '文字列', placeholder: '文字列' });
    inA.addEventListener('input', () => { cond.a = inA.value; onChange(false); });
    return [inA, op];
  }

  function setInputs(cond) {
    const op = el('select', { 'aria-label': '条件' });
    for (const [k, lab] of Object.entries(SET_OPS)) op.append(el('option', { value: k, selected: cond.op === k }, lab));
    op.addEventListener('change', () => { cond.op = op.value; onChange(false); });
    const box = el('span', { class: 'chips' });
    for (const [v, lab] of setOptions(cond.field)) {
      const cb = el('input', { type: 'checkbox', checked: (cond.vals || []).includes(v) });
      cb.addEventListener('change', () => {
        const s = new Set(cond.vals || []); cb.checked ? s.add(v) : s.delete(v); cond.vals = [...s]; onChange(false);
      });
      box.append(el('label', { class: 'chip' }, cb, lab));
    }
    return [op, box];
  }

  function condEl(cond, parent) {
    const f = FIELD[cond.field];
    const notCb = el('input', { type: 'checkbox', checked: !!cond.not });
    notCb.addEventListener('change', () => { cond.not = notCb.checked; onChange(false); });
    const inputs = f.type === 'num' ? numInputs(cond) : f.type === 'text' ? textInputs(cond) : setInputs(cond);
    const del = el('button', { type: 'button', class: 'del', title: 'この条件を削除', 'aria-label': 'この条件を削除' }, '×');
    del.addEventListener('click', () => { parent.items.splice(parent.items.indexOf(cond), 1); rerender(); onChange(true); });
    return el('div', { class: 'cond' + (cond.not ? ' negated' : '') },
      el('div', { class: 'crow' }, fieldSelect(cond), el('label', { class: 'chip notchip', title: '条件を反転（NOT）' }, notCb, 'NOT'), del),
      el('div', { class: 'crow' }, inputs),
      f.src !== 'official' ? el('div', { class: 'srcnote' }, SRC_LABEL[f.src]) : null);
  }

  function groupEl(g, parent) {
    const op = el('select', { 'aria-label': 'グループの結合方法' },
      el('option', { value: 'and', selected: g.op !== 'or' }, 'すべて満たす（AND）'),
      el('option', { value: 'or', selected: g.op === 'or' }, 'いずれかを満たす（OR）'));
    op.addEventListener('change', () => { g.op = op.value; onChange(false); });
    const notCb = el('input', { type: 'checkbox', checked: !!g.not });
    notCb.addEventListener('change', () => { g.not = notCb.checked; onChange(false); });
    const add = el('select', { class: 'addsel', 'aria-label': '条件を追加' }, el('option', { value: '' }, '＋ 条件を追加'));
    for (const [gname, keys] of FIELD_GROUPS) {
      const og = el('optgroup', { label: gname });
      for (const k of keys) og.append(el('option', { value: k }, FIELD[k].label));
      add.append(og);
    }
    add.addEventListener('change', () => {
      if (!add.value) return;
      g.items.push(newCond(add.value)); rerender(); onChange(true);
    });
    const addGroup = el('button', { type: 'button' }, '＋ グループ');
    addGroup.addEventListener('click', () => { g.items.push({ type: 'group', op: 'or', items: [] }); rerender(); onChange(true); });
    const head = el('div', { class: 'ghead' }, op, el('label', { class: 'chip notchip', title: 'グループ全体を反転（NOT）' }, notCb, 'NOT'), add, addGroup);
    if (parent) {
      const del = el('button', { type: 'button', class: 'del', title: 'このグループを削除', 'aria-label': 'このグループを削除' }, '×');
      del.addEventListener('click', () => { parent.items.splice(parent.items.indexOf(g), 1); rerender(); onChange(true); });
      head.append(del);
    }
    const body = el('div', { class: 'gbody' });
    for (const it of g.items) body.append(it.type === 'group' ? groupEl(it, g) : condEl(it, g));
    if (!g.items.length) body.append(el('div', { class: 'hint' }, parent ? '条件がありません（このグループは無視されます）' : '条件がありません。全技を表示しています。'));
    return el('div', { class: 'group' + (parent ? ' sub' : ' root') + (g.not ? ' negated' : '') }, head, body);
  }

  rerender();
  root.append(host);
  return { rerender, count: () => countConds(query) };
}
