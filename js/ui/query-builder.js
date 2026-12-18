// Detailed condition editor: field → operator → value, AND / OR groups, exclusion (NOT),
// range / multiple-value handling, ※ handling and value states.
// onChange(structural): structural = true when the editor itself must be redrawn (added / removed / field changed);
// false while typing, so the input keeps focus.
import { FIELD, FIELDS, CATEGORIES } from '../fields.js';
import { NUM_OPS, MULTI_MODES, TEXT_OPS, SET_OPS, newCond } from '../engine.js';
import { el, clear, App, charName, KIND_LABELS, SRC_LABEL, intInput, parseIntInput, chip } from './common.js';
import { charPicker } from './pop.js';
import { describeCond, isComplete } from './describe.js';

const GROUPS = [
  ['基本', ['ch', 'cat', 'name', 'cmd', 'tag']],
  ['フレーム', ['startup', 'guard', 'hit', 'active', 'act_first', 'act_last', 'act_dur', 'act_count', 'recovery', 'landing', 'total']],
  ['キャンセル・属性', ['cancel', 'attr']],
  ['ダメージ・ゲージ', ['damage', 'combo_scaling', 'sc_starter', 'sc_combo', 'sc_instant', 'sc_multiply', 'dgh', 'dlg', 'dlp', 'sa']],
  ['無敵・アーマー（備考から抽出）', ['inv_type', 'inv_first', 'inv_last']],
  ['備考・全文', ['notes', 'any']],
];
// Not in the official data: shown (disabled) so people looking for them learn why they are missing.
const MISSING = [
  ['x_guardstun', 'ガード硬直時間（公式データになし）'],
  ['x_hitstun', 'ヒット硬直時間（公式データになし）'],
];
export const MISSING_NOTE = '「ガード硬直時間」「ヒット硬直時間」（相手が動けないF数そのもの）は公式表に載っていないため検索できません。'
  + '「ガード硬直差」「ヒット硬直差」は、攻撃側と防御側のどちらが何F早く動けるかの差です。';

function fieldSelect(c, onPick) {
  const s = el('select', { class: 'fsel', 'aria-label': '項目' });
  for (const [g, keys] of GROUPS) {
    s.append(el('optgroup', { label: g }, keys.map((k) => el('option', { value: k, selected: k === c.field }, FIELD[k].label))));
  }
  s.append(el('optgroup', { label: 'データなし' }, MISSING.map(([v, t]) => el('option', { value: v, disabled: true }, t))));
  s.addEventListener('change', () => onPick(s.value));
  return s;
}

const opSelect = (ops, value, onPick, label = '条件') => {
  const s = el('select', { 'aria-label': label }, Object.entries(ops).map(([k, v]) => el('option', { value: k, selected: k === value }, typeof v === 'string' ? v : v.label)));
  s.addEventListener('change', () => onPick(s.value));
  return s;
};

function setOptions(field) {
  if (field === 'ch') return App.chars.filter((c) => c.status === 'acquired').map((c) => [c.id, c.name]);
  if (field === 'cat') return CATEGORIES.map((c) => [c, c]);
  return (FIELD[field].options || []).map((o) => [o, o]);
}

export function buildQueryEditor(host, root, onChange) {
  const box = el('div', { class: 'qb' });
  host.append(box);
  let focusNext = null;

  function redraw() {
    clear(box);
    box.append(groupEl(root, null));
    if (focusNext) { const f = box.querySelector(focusNext); if (f) f.focus(); focusNext = null; }
  }

  function condEl(c, parent, idx) {
    const f = FIELD[c.field];
    const wrap = el('div', { class: 'cond' + (c.not ? ' negated' : ''), role: 'group', 'aria-label': describeCond(c) });
    const live = el('div', { class: 'hint', 'aria-live': 'polite' });
    const status = () => {
      wrap.setAttribute('aria-label', describeCond(c));
      const msgs = [];
      if (!isComplete(c)) msgs.push('値が未入力のため、この条件は使われていません。');
      if (f.type === 'num' && (c.op === 'between' || c.op === 'outside')) {
        const a = parseIntInput(c.a), b = parseIntInput(c.b);
        if (a.ok && b.ok && a.n > b.n) msgs.push(`下限（${a.n}）が上限（${b.n}）より大きいので、${Math.min(a.n, b.n)}～${Math.max(a.n, b.n)} として判定しています。`);
      }
      live.textContent = msgs.join(' ');
      live.hidden = !msgs.length;
    };
    const changed = (structural = false) => { status(); onChange(structural); };
    const fsel = fieldSelect(c, (k) => {
      const nc = newCond(k);
      if (c.not) nc.not = true;
      parent.items[idx] = nc;
      focusNext = `.cond[data-i="${idx}"] .fsel`;
      onChange(true);
    });
    const notBtn = el('button', { type: 'button', class: 'btn sm notbtn', 'aria-pressed': String(!!c.not), title: 'この条件に当てはまる技を除外します',
      onclick: () => { c.not = !c.not; onChange(true); } }, '除外');
    const del = el('button', { type: 'button', class: 'btn icon quiet sm', 'aria-label': `条件「${describeCond(c)}」を削除`,
      onclick: () => { parent.items.splice(idx, 1); focusNext = '.gfoot button'; onChange(true); } }, '×');
    wrap.dataset.i = String(idx);
    const row1 = el('div', { class: 'crow' }, fsel, notBtn, del);
    const row2 = el('div', { class: 'crow' });
    wrap.append(row1, row2);

    if (f.type === 'num') {
      row2.append(opSelect(NUM_OPS, c.op, (v) => { c.op = v; if (v === 'is' && !c.kinds) c.kinds = []; onChange(true); }, '比較の方法'));
      if (c.op === 'is') {
        const kinds = ['blank', 'dash', 'kd', 'text', 'range', 'multi', 'ann', 'none', 'unverified'];
        row2.append(el('div', { class: 'chips' }, kinds.map((k) => chip(KIND_LABELS[k], (c.kinds || []).includes(k), (e) => {
          const s = new Set(c.kinds || []);
          if (s.has(k)) s.delete(k); else s.add(k);
          c.kinds = [...s];
          e.currentTarget.setAttribute('aria-pressed', String(s.has(k)));
          changed();
        }))));
      } else {
        const a = intInput({ value: c.a, label: NUM_OPS[c.op].arity === 2 ? '下限' : '値', onInput: (v) => { c.a = v; changed(); } });
        a.input.classList.add('vnum');
        const vals = el('span', { class: 'vals' }, el('span', { class: 'vn' }, ...a.parts));
        row2.append(vals);
        if (NUM_OPS[c.op].arity === 2) {
          const b = intInput({ value: c.b, label: '上限', onInput: (v) => { c.b = v; changed(); } });
          b.input.classList.add('vnum');
          vals.append(el('span', { 'aria-hidden': 'true' }, '～'), el('span', { class: 'vn' }, ...b.parts));
        }
        // Rarely needed options, folded. Active ones are listed in the summary so nothing is hidden silently.
        const on = [];
        if (c.mode && c.mode !== 'single') on.push(MULTI_MODES[c.mode]);
        if (c.ann) on.push('※付きも含む');
        if (c.src === 'official') on.push('公式表記の値のみ');
        const adv = el('details', { class: 'adv', open: on.length > 0 },
          el('summary', {}, '範囲・複数の値・※の扱い', on.length ? el('span', { class: 'on' }, `：${on.join('、')}`) : el('span', {}, '：単一の数値のみ・※付きは対象外')));
        const modeSel = opSelect(MULTI_MODES, c.mode || 'single', (v) => { c.mode = v; onChange(true); }, '範囲・複数の値の扱い');
        const annCb = el('input', { type: 'checkbox', checked: !!c.ann });
        annCb.addEventListener('change', () => { c.ann = annCb.checked; onChange(true); });
        const body = el('div', { class: 'advbody' },
          el('label', { class: 'row' }, el('span', { class: 'note' }, '範囲（例 15～19）・複数の値（例 4※6）'), modeSel),
          el('label', { class: 'chk' }, annCb, '※付きの値（条件付きの値）も含める'));
        if (c.field === 'total') {
          const o = el('input', { type: 'checkbox', checked: c.src === 'official' });
          o.addEventListener('change', () => { if (o.checked) c.src = 'official'; else delete c.src; onChange(true); });
          body.append(el('label', { class: 'chk' }, o, '公式の「全体」表記の値だけを使う（計算値を除く）'));
        }
        body.append(el('p', { class: 'note' }, '空欄・ー・D（ダウン）・文字の表記・未取得は、どの数値条件にも一致しません。「除外」や「以外」にしても一致しません。'));
        adv.append(body);
        wrap.append(adv);
      }
    } else if (f.type === 'text') {
      row2.append(opSelect(TEXT_OPS, c.op, (v) => { c.op = v; changed(); }, '一致の方法'));
      const inp = el('input', { type: 'text', class: 'vtxt', value: c.a ?? '', 'aria-label': `${f.label}の文字`, placeholder: '文字を入力' });
      inp.addEventListener('input', () => { c.a = inp.value; changed(); });
      row2.append(inp);
    } else {
      row2.append(opSelect(SET_OPS, c.op, (v) => { c.op = v; changed(); }, '含み方'));
      if (c.field === 'ch') {
        const btn = el('button', { type: 'button', class: 'btn caret', 'aria-haspopup': 'dialog' },
          (c.vals || []).length ? (c.vals || []).map(charName).join('・') : 'キャラクターを選ぶ');
        btn.addEventListener('click', () => {
          const sel = new Set(c.vals || []);
          charPicker(btn, { multi: true, selected: sel, onChange: () => { c.vals = [...sel]; changed(); }, onClose: () => onChange(true), title: '条件にするキャラクター' });
        });
        row2.append(btn);
      } else {
        row2.append(el('div', { class: 'chips' }, setOptions(c.field).map(([v, t]) => chip(t, (c.vals || []).includes(v), (e) => {
          const s = new Set(c.vals || []);
          if (s.has(v)) s.delete(v); else s.add(v);
          c.vals = [...s];
          e.currentTarget.setAttribute('aria-pressed', String(s.has(v)));
          changed();
        }))));
      }
    }
    wrap.append(el('div', { class: 'src' }, `出典：${SRC_LABEL[f.src]}`), live);
    status();
    return wrap;
  }

  function groupEl(g, parent, idx) {
    const isRoot = !parent;
    const wrap = el('div', { class: 'group' + (isRoot ? '' : ' sub') + (g.not ? ' negated' : ''), role: 'group', 'aria-label': isRoot ? '検索条件' : 'グループ' });
    const head = el('div', { class: 'ghead' },
      el('span', { class: 'label' }, isRoot ? '条件の組み合わせ' : 'グループ'),
      el('div', { class: 'seg', role: 'group', 'aria-label': '組み合わせ方' },
        ['and', 'or'].map((op) => el('button', { type: 'button', 'aria-pressed': String(g.op === op), onclick: () => { g.op = op; onChange(true); } },
          op === 'and' ? 'すべて満たす' : 'いずれかを満たす'))),
      el('button', { type: 'button', class: 'btn sm notbtn', 'aria-pressed': String(!!g.not), title: 'このグループ全体に当てはまる技を除外します',
        onclick: () => { g.not = !g.not; onChange(true); } }, isRoot ? '全体を反転' : 'グループを除外'),
      isRoot ? null : el('button', { type: 'button', class: 'btn icon quiet sm', 'aria-label': 'グループを削除', onclick: () => { parent.items.splice(idx, 1); onChange(true); } }, '×'));
    const body = el('div', { class: 'gbody' });
    if (!g.items.length) body.append(el('p', { class: 'hint' }, isRoot ? '条件はまだありません。下のボタンで追加してください。' : '空のグループです（条件を追加してください）。'));
    g.items.forEach((it, i) => {
      if (i > 0) body.append(el('div', { class: 'joiner', 'aria-hidden': 'true' }, g.op === 'or' ? 'または' : 'かつ'));
      body.append(it.type === 'group' ? groupEl(it, g, i) : condEl(it, g, i));
    });
    const add = el('div', { class: 'gfoot' },
      el('button', { type: 'button', class: 'btn sm', onclick: () => {
        g.items.push(newCond('startup'));
        onChange(true);
        const all = box.querySelectorAll('.fsel');
        (all[all.length - 1])?.focus();
      } }, '＋ 条件を追加'),
      el('button', { type: 'button', class: 'btn sm', onclick: () => { g.items.push({ type: 'group', op: 'or', items: [newCond('startup')] }); onChange(true); } }, '＋ グループを追加'));
    wrap.append(head, body, add);
    return wrap;
  }

  redraw();
  return { redraw, setRoot(r) { root = r; redraw(); } };
}

// Fields whose values can be listed as chips in the quick bar.
export { FIELDS };
