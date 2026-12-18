// Page: 技性能比較. Moves are columns, fields are rows. No overall score or ranking is made.
import { FIELD, FIELDS } from '../fields.js';
import { el, clear, App, charName, renderCell, movePicker, Selection, acquiredChars } from './common.js';
import { openDetail } from './detail.js';
import { copyUrl } from './search.js';

const DEFAULT_FIELDS = ['cat', 'cmd', 'startup', 'active', 'act_dur', 'recovery', 'total', 'hit', 'guard', 'cancel', 'damage',
  'combo_scaling', 'dgh', 'dlg', 'dlp', 'sa', 'attr', 'inv_type', 'notes'];
const PICKABLE = FIELDS.filter((f) => !['ch', 'name', 'any'].includes(f.key)).map((f) => f.key);

function plain(f, m) {
  if (f.type !== 'num') return null;
  const v = f.get(m);
  return v.k === 'num' && !v.a ? v.v[0] : null;
}

export function renderCompare(main, urlState, nav) {
  const st = {
    ids: (Array.isArray(urlState?.ids) ? urlState.ids : Selection.get()).filter((id) => App.byId[id]),
    fields: Array.isArray(urlState?.fields) ? urlState.fields.filter((k) => PICKABLE.includes(k)) : DEFAULT_FIELDS,
    base: urlState?.base && App.byId[urlState.base] ? urlState.base : null,
  };
  const save = (push = true) => { Selection.set(st.ids); nav.replace('compare', null, st, push); };

  let pickId = null;
  const picker = movePicker({ charId: acquiredChars()[0].id, onChange: (id) => { pickId = id; } });
  const addBtn = el('button', { type: 'button', class: 'primary', onclick: () => { if (pickId && !st.ids.includes(pickId)) { st.ids.push(pickId); draw(); save(); } } }, '追加');
  const nameIn = el('input', { type: 'search', placeholder: '例：しゃがみ中K', class: 'txt', 'aria-label': '技名の先頭' });
  const addSame = el('button', { type: 'button', onclick: () => {
    const p = nameIn.value.trim().normalize('NFKC');
    if (!p) return;
    for (const m of App.moves) if (m.name.normalize('NFKC').startsWith(p) && !st.ids.includes(m.id)) st.ids.push(m.id);
    draw(); save();
  } }, '全キャラから追加');
  const fieldBox = el('details', { class: 'fieldpick' }, el('summary', {}, '比較する項目を選ぶ'),
    el('div', { class: 'chips' }, PICKABLE.map((k) => {
      const cb = el('input', { type: 'checkbox', checked: st.fields.includes(k) });
      cb.addEventListener('change', () => { st.fields = PICKABLE.filter((x) => (x === k ? cb.checked : st.fields.includes(x))); draw(); save(false); });
      return el('label', { class: 'chip' }, cb, FIELD[k].label);
    })));

  const out = el('div', { class: 'cmpwrap' });
  main.append(
    el('div', { class: 'pagehead' }, el('h1', {}, '技性能比較'),
      el('button', { type: 'button', onclick: (e) => copyUrl(e.target) }, 'URLをコピー'),
      el('button', { type: 'button', onclick: () => { st.ids = []; st.base = null; draw(); save(); } }, 'すべて外す')),
    el('div', { class: 'toolbar' }, el('span', {}, '技を追加：'), picker, addBtn),
    el('div', { class: 'toolbar' }, el('span', {}, '同じ名前で始まる技：'), nameIn, addSame,
      el('span', { class: 'note' }, '全技横断検索の結果でチェックした技もここに入ります。')),
    fieldBox,
    el('p', { class: 'note' }, '太字の緑は最大、青は最小です（※付き・範囲・複数値・空欄は比較に使いません）。基準の技を選ぶと、各技との差を表示します。技の優劣を一つの数値にまとめた評価はしていません。'),
    out);

  function draw() {
    clear(out);
    const ms = st.ids.map((id) => App.byId[id]);
    if (!ms.length) { out.append(el('p', { class: 'empty' }, '比較する技がありません。上の欄から追加してください。')); return; }
    const base = st.base ? App.byId[st.base] : null;
    const head = el('tr', {}, el('th', { class: 'stick' }, '項目'),
      ms.map((m) => el('th', { class: m.id === st.base ? 'basecol' : '' },
        el('div', { class: 'chtag' }, charName(m.ch)),
        el('button', { type: 'button', class: 'mvbtn', onclick: () => openDetail(m.id) }, m.name),
        el('div', { class: 'colbtns' },
          el('button', { type: 'button', class: 'small', onclick: () => { st.base = st.base === m.id ? null : m.id; draw(); save(false); } }, m.id === st.base ? '基準を解除' : '基準にする'),
          el('button', { type: 'button', class: 'small del', 'aria-label': 'この技を外す', onclick: () => { st.ids = st.ids.filter((x) => x !== m.id); if (st.base === m.id) st.base = null; draw(); save(); } }, '×')))),
      el('th', {}, '最大 / 最小 / 差'));
    const rows = st.fields.map((k) => {
      const f = FIELD[k];
      const nums = ms.map((m) => plain(f, m));
      const valid = nums.filter((x) => x !== null);
      const mx = valid.length ? Math.max(...valid) : null, mn = valid.length ? Math.min(...valid) : null;
      const bv = base ? plain(f, base) : null;
      return el('tr', {}, el('th', { class: 'stick', scope: 'row' }, f.label),
        ms.map((m, i) => {
          const cell = el('td', {}, renderCell(k, m));
          if (valid.length > 1 && mx !== mn) {
            if (nums[i] === mx) cell.classList.add('isMax');
            if (nums[i] === mn) cell.classList.add('isMin');
          }
          if (bv !== null && nums[i] !== null && m.id !== st.base) {
            const d = nums[i] - bv;
            cell.append(el('span', { class: 'diff ' + (d > 0 ? 'pos' : d < 0 ? 'neg' : 'zero') }, ` (${d > 0 ? '+' : ''}${d})`));
          }
          return cell;
        }),
        el('td', { class: 'stats' }, valid.length ? `${mx} / ${mn} / ${mx - mn}` : ''));
    });
    out.append(el('div', { class: 'tw cmp' }, el('table', { class: 'grid cmpgrid' }, el('thead', {}, head), el('tbody', {}, rows))));
  }
  draw();
  save(false);
}
