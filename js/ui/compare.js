// Page: 技の比較 — 1 to 4 moves side by side; 5 or more as a one-move-per-row list that can be sorted.
import { FIELD, CATEGORIES } from '../fields.js';
import { sortMoves, normText } from '../engine.js';
import { el, clear, App, charName, renderCell, Selection, copyUrl, headLabel, chip, isPhone } from './common.js';
import { openDetail } from './detail.js';
import { kana } from './pop.js';
import { NUMERIC } from './columns.js';

const CMP_FIELDS = ['startup', 'active', 'act_dur', 'recovery', 'total', 'hit', 'guard', 'damage', 'cancel', 'attr', 'combo_scaling', 'dgh', 'dlg', 'dlp', 'sa', 'inv_type', 'inv_first', 'inv_last', 'cmd', 'notes'];
const WIDE = new Set(['notes', 'cmd', 'cancel', 'inv_type']);
const DEFAULT_FIELDS = ['startup', 'active', 'recovery', 'total', 'hit', 'guard', 'damage', 'cancel', 'attr', 'dgh', 'dlg', 'sa', 'inv_type', 'notes'];

const single = (key, m) => {
  const f = FIELD[key];
  if (!f || f.type !== 'num') return null;
  const v = f.get(m);
  return v.k === 'num' && !v.a ? v.v[0] : null;
};

function normalize(s) {
  const ids = (s && Array.isArray(s.ids) ? s.ids : Selection.get()).filter((id) => App.byId[id]);
  const fields = s && Array.isArray(s.fields) ? s.fields.filter((k) => CMP_FIELDS.includes(k)) : DEFAULT_FIELDS.slice();
  return { ids: [...new Set(ids)], fields: fields.length ? fields : DEFAULT_FIELDS.slice(), base: s && s.ids && s.base && ids.includes(s.base) ? s.base : (ids[0] || null),
    sort: s && Array.isArray(s.sort) ? s.sort.filter((x) => FIELD[x.field]) : [] };
}

export function renderCompare(main, urlSt, nav) {
  const st = normalize(urlSt);
  const save = (push) => {
    Selection.set(st.ids);
    nav.replace('compare', null, { ids: st.ids, fields: st.fields, base: st.base, sort: st.sort.length ? st.sort : undefined }, push);
  };

  // ---------- add moves ----------
  const chSel = el('select', { 'aria-label': 'キャラクターで絞り込み' }, el('option', { value: '' }, '全キャラ'),
    App.chars.filter((c) => c.status === 'acquired').map((c) => el('option', { value: c.id }, c.name)));
  const catSel = el('select', { 'aria-label': '技分類で絞り込み' }, el('option', { value: '' }, '全分類'), CATEGORIES.map((c) => el('option', { value: c }, c)));
  const q = el('input', { type: 'search', placeholder: '技名・コマンドで探す（例：しゃがみ中K）', 'aria-label': '追加する技を技名・コマンドで探す' });
  const res = el('div', { class: 'addres', role: 'list', 'aria-label': '追加できる技' });
  const bulk = el('div', { class: 'row' });
  const resNote = el('p', { class: 'note', role: 'status' });

  function candidates() {
    const t = kana(q.value);
    const ch = chSel.value, cat = catSel.value;
    if (!t && !ch) return null;
    return App.moves.filter((m) => (!ch || m.ch === ch) && (!cat || m.cat === cat)
      && (!t || kana(m.name).includes(t) || kana(m.cmd.tok.map((x) => x[1]).join('') + m.cmd.text).includes(t)));
  }
  function drawAdd() {
    clear(res); clear(bulk);
    const list = candidates();
    if (!list) { res.hidden = true; resNote.textContent = '技名・コマンドを入力するか、キャラクターを選ぶと候補が出ます。検索結果やキャラ別の表から ✓ で追加することもできます。'; return; }
    res.hidden = false;
    resNote.textContent = `${list.length}件が見つかりました${list.length > 80 ? '（先頭80件を表示）' : ''}`;
    for (const m of list.slice(0, 80)) {
      const inList = st.ids.includes(m.id);
      res.append(el('button', { type: 'button', role: 'listitem', 'aria-disabled': String(inList), onclick: () => { if (!inList) { st.ids.push(m.id); if (!st.base) st.base = m.id; refresh(true); } } },
        el('span', { class: 'ch' }, charName(m.ch)), el('span', { class: 'nm' }, m.name),
        el('span', { class: 'in' }, inList ? '追加済み' : `発生 ${renderCell('startup', m).textContent}・ガード ${renderCell('guard', m).textContent}`)));
    }
    // Same name across characters: exact name or names that start with the text.
    const t = normText(q.value);
    if (t) {
      const same = App.moves.filter((m) => (!catSel.value || m.cat === catSel.value) && normText(m.name).startsWith(t));
      const add = same.filter((m) => !st.ids.includes(m.id));
      if (same.length > 1) {
        bulk.append(el('button', { type: 'button', class: 'btn', disabled: !add.length, onclick: () => {
          st.ids.push(...add.map((m) => m.id)); if (!st.base) st.base = st.ids[0]; refresh(true);
        } }, `「${q.value.trim()}」で始まる技を全キャラ分追加（${add.length}件${same.length !== add.length ? `／該当${same.length}件` : ''}）`));
      }
    }
  }
  for (const x of [q, chSel, catSel]) x.addEventListener(x === q ? 'input' : 'change', drawAdd);

  // ---------- selected list ----------
  const clearAllBtn = el('button', { type: 'button', class: 'btn sm quiet phoneonly', onclick: () => { st.ids = []; st.base = null; refresh(true); } }, 'すべて外す');
  const selBox = el('div', { class: 'selchips', 'aria-label': '比較中の技' });
  const fieldBox = el('div', { class: 'chips', role: 'group', 'aria-label': '比較する項目' });
  const out = el('div');
  const countEl = el('div', { class: 'count', role: 'status', 'aria-live': 'polite' });

  function drawSel() {
    clear(selBox);
    // Phones show each move once, as a card below; here only the way to clear them all.
    for (const id of isPhone() ? [] : st.ids) {
      const m = App.byId[id];
      selBox.append(el('span', { class: 'tag' + (id === st.base ? ' base' : '') },
        el('span', {}, `${charName(m.ch)} ${m.name}${id === st.base ? '（基準）' : ''}`),
        el('button', { type: 'button', 'aria-label': `${charName(m.ch)} ${m.name}を比較から外す`, onclick: () => {
          st.ids = st.ids.filter((x) => x !== id);
          if (st.base === id) st.base = st.ids[0] || null;
          refresh(true);
        } }, '×')));
    }
    if (st.ids.length > 4 && !isPhone()) {
      // Many moves: the list of names folds away so the comparison itself comes first.
      const tags = [...selBox.childNodes];
      selBox.append(el('details', { class: 'more' }, el('summary', {}, `比較中の${st.ids.length}件を表示・外す`), el('div', { class: 'row' }, tags)));
    }
    if (st.ids.length && !isPhone()) selBox.append(el('button', { type: 'button', class: 'btn sm quiet', onclick: () => { st.ids = []; st.base = null; refresh(true); } }, 'すべて外す'));
    clearAllBtn.classList.toggle('gone', !st.ids.length);
  }
  function drawFields() {
    clear(fieldBox);
    for (const k of CMP_FIELDS) {
      fieldBox.append(chip(headLabel(k), st.fields.includes(k), () => {
        st.fields = st.fields.includes(k) ? st.fields.filter((x) => x !== k) : CMP_FIELDS.filter((x) => x === k || st.fields.includes(x));
        refresh(true);
        fieldBox.querySelectorAll('.chip')[CMP_FIELDS.indexOf(k)]?.focus();
      }, { title: FIELD[k].label }));
    }
  }

  // Max / min / difference from the base move for one field.
  function stats(key, moves) {
    const vals = moves.map((m) => single(key, m)).filter((v) => v !== null);
    if (vals.length < 2) return null;
    const max = Math.max(...vals), min = Math.min(...vals);
    return max === min ? null : { max, min };
  }
  function valueCell(key, m, s, baseM) {
    const cell = el('span', {}, renderCell(key, m));
    const v = single(key, m);
    if (s && v !== null) {
      if (v === s.max) cell.append(el('span', { class: 'mm max', title: '比較中の最大値（良し悪しではありません）' }, '最大'));
      if (v === s.min) cell.append(el('span', { class: 'mm min', title: '比較中の最小値（良し悪しではありません）' }, '最小'));
    }
    if (baseM && m !== baseM && v !== null) {
      const b = single(key, baseM);
      if (b !== null) cell.append(el('span', { class: 'diff', title: '基準の技との差' }, `(${v - b > 0 ? '+' : ''}${v - b})`));
    }
    return cell;
  }

  function drawCompare() {
    clear(out);
    const moves = st.ids.map((id) => App.byId[id]);
    clear(countEl).append(el('b', {}, String(moves.length)), '件を比較中');
    if (!moves.length) {
      out.append(el('div', { class: 'empty' }, el('strong', {}, '比較する技がありません'),
        el('p', {}, '上の検索欄で技を探して追加するか、横断検索・キャラ別の表で ✓ を付けてください。')));
      return;
    }
    const baseM = App.byId[st.base] || null;
    const fields = st.fields;
    if (moves.length <= 4 && !(isPhone() && moves.length > 3)) {
      // Side by side: one column per move.
      const head = el('tr', {}, el('th', { scope: 'col' }, el('span', { class: 'sr' }, '項目')),
        moves.map((m) => el('th', { scope: 'col', class: m === baseM ? 'basecol' : '' },
          el('div', { class: 'ch' }, charName(m.ch)),
          el('button', { type: 'button', class: 'mv', onclick: () => openDetail(m.id, nav) }, m.name),
          el('div', { class: 'cmpbtns' },
            m === baseM ? el('span', { class: 'note' }, '基準') : el('button', { type: 'button', class: 'btn sm quiet', 'aria-label': `${m.name}を基準にする`, onclick: () => { st.base = m.id; refresh(true); } }, isPhone() ? '基準に' : '基準にする'),
            el('button', { type: 'button', class: 'btn sm quiet', 'aria-label': `${m.name}を外す`, onclick: () => { st.ids = st.ids.filter((x) => x !== m.id); if (st.base === m.id) st.base = st.ids[0] || null; refresh(true); } }, '外す')))));
      const body = fields.map((k) => {
        const s = stats(k, moves);
        return el('tr', {}, el('th', { scope: 'row', title: FIELD[k].label }, headLabel(k)), moves.map((m) => el('td', { class: m === baseM ? 'basecol' : '' }, valueCell(k, m, s, baseM))));
      });
      out.append(el('div', { class: 'cmpcols' }, el('table', {}, el('thead', {}, head), el('tbody', {}, body))));
    } else {
      // Many moves: one row per move, sortable, no 32-column sideways table.
      const sorted = sortMoves(moves, st.sort, { charOrder: App.charOrder });
      const statsOf = Object.fromEntries(fields.map((k) => [k, stats(k, moves)]));
      const th = (k) => {
        const si = st.sort.findIndex((s) => s.field === k);
        const s = si >= 0 ? st.sort[si] : null;
        return el('th', { scope: 'col', class: NUMERIC.has(k) ? 'r' : '', 'aria-sort': s ? (s.dir === 'desc' ? 'descending' : 'ascending') : null },
          el('button', { type: 'button', class: 'hb', title: `${FIELD[k].label}で並べ替え`, onclick: () => {
            st.sort = s && s.dir === 'asc' ? [{ field: k, dir: 'desc' }] : s ? [] : [{ field: k, dir: 'asc' }];
            refresh(true);
          } }, headLabel(k), s ? el('span', { class: 'arrow' }, s.dir === 'desc' ? '▼' : '▲') : null));
      };
      const removeBtn = (m, text) => el('button', { type: 'button', class: 'btn sm quiet', 'aria-label': `${charName(m.ch)} ${m.name}を外す`, onclick: () => { st.ids = st.ids.filter((x) => x !== m.id); if (st.base === m.id) st.base = st.ids[0] || null; refresh(true); } }, text);
      const baseBtn = (m) => m === baseM ? null : el('button', { type: 'button', class: 'btn sm quiet', onclick: () => { st.base = m.id; refresh(true); } }, '基準にする');
      if (isPhone()) {
        // Phones: the same aligned-column list as the other pages. One tap on a column head sorts by it;
        // the columns are the first chosen numeric items (change them under 「比較する項目を選ぶ」).
        const num = fields.filter((k) => NUMERIC.has(k));
        const ks = [...['startup', 'guard', 'hit', 'damage'].filter((k) => num.includes(k)), ...num].filter((k, i, a) => a.indexOf(k) === i).slice(0, (window.innerWidth || 390) >= 390 ? 4 : 3);
        const head = el('div', { class: 'lhead' }, el('span', { class: 'lname' }, el('b', {}, String(moves.length)), '件'),
          ks.map((k) => {
            const si = st.sort.findIndex((x) => x.field === k);
            const cur = si >= 0 ? st.sort[si] : null;
            return el('button', { type: 'button', class: 'lk' + (cur ? ' sorted' : '') + (headLabel(k).length > 3 ? ' small' : ''),
              'aria-label': `${FIELD[k].label}で並べ替え${cur ? `（現在${cur.dir === 'desc' ? '大きい順' : '小さい順'}）` : ''}`,
              onclick: () => { st.sort = cur && cur.dir === 'asc' ? [{ field: k, dir: 'desc' }] : cur ? [] : [{ field: k, dir: 'asc' }]; refresh(true); } },
              headLabel(k), cur ? el('span', { class: 'arrow', 'aria-hidden': 'true' }, cur.dir === 'desc' ? '▼' : '▲') : null);
          }));
        const cell = (k, m) => {
          const v = single(k, m), sk = statsOf[k];
          const extra = [];
          if (sk && v !== null && v === sk.max) extra.push(el('small', { class: 'mm2 max' }, '最大'));
          if (sk && v !== null && v === sk.min) extra.push(el('small', { class: 'mm2 min' }, '最小'));
          if (baseM && m !== baseM && v !== null) { const b = single(k, baseM); if (b !== null && v !== b) extra.push(el('small', { class: 'diff' }, `${v - b > 0 ? '+' : ''}${v - b}`)); }
          return el('span', { class: 'lv stack' }, renderCell(k, m), extra.length ? el('span', { class: 'sub' }, extra) : null);
        };
        const ul = el('ul', { class: 'mlist v2 tall', 'aria-label': '比較中の技' }, sorted.map((m) => el('li', { class: m === baseM ? 'selrow' : '' },
          el('button', { type: 'button', class: 'main', 'aria-label': `${charName(m.ch)} ${m.name}（詳細を開く）`, onclick: () => openDetail(m.id, nav) },
            el('span', { class: 'lname' }, el('span', { class: 'ch' }, charName(m.ch), m === baseM ? '・基準' : ''), el('span', { class: 'nm' }, m.name)),
            ks.map((k) => cell(k, m))))));
        for (const x of [head, ul]) x.style.setProperty('--n', String(ks.length));
        const baseSel = el('select', { 'aria-label': '差を出す基準の技', onchange: () => { st.base = baseSel.value || null; refresh(true); } },
          el('option', { value: '' }, '基準なし'), moves.map((m) => el('option', { value: m.id, selected: m === baseM }, `${charName(m.ch)} ${m.name}`)));
        out.append(el('label', { class: 'fld basesel' }, el('span', { class: 'label' }, '差を出す基準の技'), baseSel),
          el('div', { class: 'rview' }, head, ul),
          el('p', { class: 'note' }, '行をタップすると詳細が開き、そこで比較から外せます。表示する項目は「比較する項目を選ぶ」で変えられます（発生・ガード・ヒット・ダメージを優先して表示）。'));
      } else {
        const table = el('table', { class: 'grid cmplist' },
          el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, '技'), fields.map(th), el('th', { scope: 'col' }, el('span', { class: 'sr' }, '操作')))),
          el('tbody', {}, sorted.map((m) => el('tr', { class: m === baseM ? 'selrow' : '' },
            el('td', {}, el('div', { class: 'note' }, charName(m.ch), m === baseM ? '（基準）' : ''), el('button', { type: 'button', class: 'mv', onclick: () => openDetail(m.id, nav) }, m.name)),
            fields.map((k) => el('td', { class: NUMERIC.has(k) ? 'r' : '' }, valueCell(k, m, statsOf[k], baseM))),
            el('td', {}, el('div', { class: 'cmpbtns' }, m === baseM ? null : el('button', { type: 'button', class: 'btn sm quiet', onclick: () => { st.base = m.id; refresh(true); } }, '基準'), removeBtn(m, '外す')))))));
        out.append(el('p', { class: 'note' }, `${moves.length}件あるため、1行に1技の一覧で表示しています。見出しを押すと並べ替えます。`), el('div', { class: 'tw scroll cmpwrap' }, table));
      }
    }
    out.append(el('p', { class: 'note' }, '「最大」「最小」は比較中の技の中での値の大小で、性能の良し悪しではありません。（ ）内は基準の技との差です。※付き・範囲・空欄・D などは比べていません。'));
  }

  function refresh(push) { drawSel(); drawFields(); drawAdd(); drawCompare(); save(push); }

  main.append(
    el('div', { class: 'pagehead' }, el('h1', {}, '技の比較'), countEl, el('button', { type: 'button', class: 'btn sm quiet', onclick: (e) => copyUrl(e.currentTarget) }, 'URLをコピー'), clearAllBtn),
    el('details', { class: 'addbox', open: st.ids.length === 0 || (!isPhone() && st.ids.length <= 4) }, el('summary', {}, '＋ 技を探して追加'),
      el('section', { class: 'cmpadd', 'aria-label': '技を追加' },
        el('div', { class: 'row' }, q, chSel, catSel), resNote, bulk, res)),
    el('section', { 'aria-label': '比較中の技' }, selBox),
    el('details', { class: 'more' }, el('summary', {}, '比較する項目を選ぶ'), fieldBox),
    out);
  refresh(false);
}
