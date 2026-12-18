// Page: 確定反撃の候補 — the opponent's move (or a typed guard advantage) and your character, kept apart.
import { CATEGORIES } from '../fields.js';
import { punishCandidates, pickValue, fmtSigned, usageClass, USAGE, USAGE_SHORT } from '../calc.js';
import { el, clear, App, charName, acquiredChars, renderCell, isPhone, copyUrl, intInput, parseIntInput, chip, seg } from './common.js';
import { openDetail } from './detail.js';
import { charPicker, movePickButton } from './pop.js';

const DEFAULT_CATS = ['通常技', '特殊技', '必殺技', 'スーパーアーツ', '通常投げ'];
const NORMAL_USE = new Set(['normal', 'cond', 'unknown']);

function normalize(s) {
  const first = acquiredChars()[0].id;
  const o = s || {};
  const opp = App.charById[o.opp] ? o.opp : first;
  const mv = o.mv && App.byId[o.mv] ? o.mv : null;
  return {
    opp, mv,
    me: App.charById[o.me] && App.charById[o.me].status === 'acquired' ? o.me : (App.charById[opp].status === 'acquired' ? opp : first),
    how: ['only', 'min', 'max', 'manual'].includes(o.how) ? o.how : 'only',
    manual: typeof o.manual === 'string' || typeof o.manual === 'number' ? String(o.manual) : '',
    ann: !!o.ann,
    cats: Array.isArray(o.cats) ? o.cats.filter((c) => CATEGORIES.includes(c)) : DEFAULT_CATS.slice(),
    use: o.use === 'all' ? 'all' : 'normal',
  };
}

export function renderPunish(main, urlSt, nav) {
  const st = normalize(urlSt);
  const save = (push) => nav.replace('punish', null, { ...st }, push);
  const stepA = el('section', { class: 'step', 'aria-labelledby': 'pA' });
  const stepB = el('section', { class: 'step', 'aria-labelledby': 'pB' });
  const premise = el('div', { class: 'premise', role: 'status', 'aria-live': 'polite' });
  const out = el('div');

  function drawA() {
    clear(stepA);
    stepA.append(el('h2', { id: 'pA' }, '1. 相手の技（自分がガードした技）'),
      seg([['move', '技を選ぶ'], ['manual', 'ガード硬直差を入力']], st.how === 'manual' ? 'manual' : 'move', (v) => {
        st.how = v === 'manual' ? 'manual' : 'only'; drawA(); calc(true);
      }, '指定方法'));
    if (st.how === 'manual') {
      const inp = intInput({ value: st.manual, label: '相手の技のガード硬直差', placeholder: '例 -10', onInput: (v) => { st.manual = v; calc(false); } });
      stepA.append(el('label', { class: 'row' }, el('span', { class: 'label' }, 'ガード硬直差'), ...inp.parts, el('span', { class: 'unit' }, 'F')),
        el('p', { class: 'note' }, '相手側から見た値を入れます（例：−10Fの技なら -10）。'));
      return;
    }
    stepA.append(movePickButton({ moveId: st.mv, charId: st.opp, label: '相手の技', placeholder: '相手のキャラと技を選ぶ',
      onPick: (id, ch) => { st.mv = id; st.opp = ch; st.how = 'only'; drawA(); calc(true); } }));
    const m = st.mv ? App.byId[st.mv] : null;
    if (m) {
      const g = m.f.guard;
      stepA.append(el('div', { class: 'row' }, el('span', { class: 'label' }, 'ガード硬直差'), renderCell('guard', m),
        el('span', { class: 'note' }, `公式表記「${m.raw.guard_advantage || '空欄'}」`)));
      if (g.k === 'range' || g.k === 'multi') {
        stepA.append(el('label', { class: 'row' }, el('span', { class: 'note' }, '範囲・複数の値のうち'),
          seg([['min', '最小値'], ['max', '最大値']], st.how === 'max' ? 'max' : 'min', (v) => { st.how = v; calc(true); }, '使う値')));
        if (st.how === 'only') st.how = 'min';
      }
    }
  }

  function drawB() {
    clear(stepB);
    const meBtn = el('button', { type: 'button', class: 'btn caret charbtn', 'aria-haspopup': 'dialog', 'aria-label': `自分のキャラ：${charName(st.me)}（変更）` }, charName(st.me));
    meBtn.addEventListener('click', () => charPicker(meBtn, { selected: st.me, title: '自分のキャラ', onPick: (id) => { st.me = id; drawB(); calc(true); } }));
    const cats = el('div', { class: 'chips cats', role: 'group', 'aria-label': '候補にする技分類' },
      CATEGORIES.map((c) => chip(c === 'スーパーアーツ' ? 'SA' : c, st.cats.includes(c), () => {
        st.cats = st.cats.includes(c) ? st.cats.filter((x) => x !== c) : CATEGORIES.filter((x) => x === c || st.cats.includes(x));
        drawB(); calc(true);
      }, { title: c })));
    const ann = el('input', { type: 'checkbox', checked: st.ann });
    ann.addEventListener('change', () => { st.ann = ann.checked; calc(true); });
    stepB.append(el('h2', { id: 'pB' }, '2. 自分のキャラ'), meBtn, cats, el('label', { class: 'chk' }, ann, '発生が※付き（条件付き）の技も候補に入れる'));
  }

  function calc(push) {
    clear(premise); clear(out);
    let adv = null, srcText = '';
    let srcNote = '';
    if (st.how === 'manual') {
      const p = parseIntInput(st.manual);
      if (p.empty) { premise.append(el('span', {}, 'ガード硬直差を入力してください（例：-10）')); save(push); return; }
      if (!p.ok) { premise.append(el('span', { class: 'errmsg' }, p.msg)); save(push); return; }
      adv = p.n; srcText = '手入力';
    } else {
      const m = st.mv ? App.byId[st.mv] : null;
      if (!m) {
        premise.append(el('span', {}, '相手の技を選ぶと、反撃に使える自分の技がここに並びます。'));
        out.append(el('div', { class: 'empty' }, el('strong', {}, '相手の技を選んでください'), el('p', {}, '技が分からないときは「ガード硬直差を入力」に切り替えて、数値で探せます。')));
        save(push); return;
      }
      const pv = pickValue(m.f.guard, st.how === 'only' ? 'only' : st.how);
      if (!pv) {
        premise.append(el('span', {}, `${charName(m.ch)}「${m.name}」のガード硬直差は「${m.raw.guard_advantage || '空欄'}」で、1つの数値ではないため計算できません。`),
          el('button', { type: 'button', class: 'btn sm', onclick: () => { st.how = 'manual'; drawA(); calc(true); } }, '数値を入力して探す'));
        save(push); return;
      }
      adv = pv.value;
      srcText = `${charName(m.ch)}「${m.name}」のガード硬直差（公式表記「${m.raw.guard_advantage}」）`;
      srcNote = pv.note;
    }
    if (adv >= 0) {
      premise.append(el('span', { class: 'big' }, `相手の技：${fmtSigned(adv)}F`), el('span', { class: 'arrow', 'aria-hidden': 'true' }, '→'),
        el('span', { class: 'big' }, '反撃の候補はありません'), el('span', { class: 'src' }, `${srcText}。ガードした側が不利か五分のため、フレーム上の確定反撃はありません。`));
      save(push); return;
    }
    premise.append(el('span', { class: 'big' }, `相手の技：${fmtSigned(adv)}F`), el('span', { class: 'arrow', 'aria-hidden': 'true' }, '→'),
      el('span', { class: 'big' }, `自分は発生${-adv}F以下が候補`),
      el('span', { class: 'src' }, `${srcText}${srcNote ? '・' + srcNote : ''}。余裕F＝${-adv}−発生。`));

    const pool = (App.byChar[st.me] || []).filter((m) => st.cats.includes(m.cat));
    const r = punishCandidates(adv, pool, { excludeAnnotated: !st.ann });
    const all = r.list.map((x) => ({ ...x, use: usageClass(x.move) }));
    const normal = all.filter((x) => NORMAL_USE.has(x.use));
    const list = st.use === 'all' ? all : normal;
    App.shown = list.map((x) => x.move.id);
    const hidden = all.length - normal.length;
    const byUse = {};
    for (const x of all) if (!NORMAL_USE.has(x.use)) byUse[x.use] = (byUse[x.use] || 0) + 1;

    out.append(el('div', { class: 'rbar' },
      el('div', { class: 'count', role: 'status' }, el('b', {}, String(list.length)), `件（${charName(st.me)}）`),
      seg([['normal', `${isPhone() ? '通常状態' : '通常状態から出せる技'}（${normal.length}）`], ['all', `${isPhone() ? 'すべて' : 'すべての候補'}（${all.length}）`]], st.use, (v) => { st.use = v; calc(true); }, '候補の範囲'),
      el('button', { type: 'button', class: 'btn sm quiet deskonly', onclick: (e) => copyUrl(e.currentTarget) }, 'URLをコピー')));
    if (st.use === 'normal' && hidden) {
      const why = `ジャンプ中・派生・パリィ中などでしか出せない技 ${hidden}件を除いています（${Object.entries(byUse).map(([k, v]) => `${USAGE_SHORT[k]} ${v}`).join('・')}）。出し方はコマンド表記から判定しており、判定できないものは「未判定」として残しています。`;
      out.append(isPhone() ? el('details', { class: 'more note' }, el('summary', {}, `通常状態で出せない技 ${hidden}件を除外中`), el('p', {}, why)) : el('p', { class: 'note' }, why));
    }
    if (!list.length) {
      out.append(el('div', { class: 'empty' }, el('strong', {}, `発生${-adv}F以下の技はありません`), el('p', {}, '技分類や※付きの扱いを変えると見つかる場合があります。')));
    } else if (isPhone()) {
      // Same aligned columns as the other move lists: name, then 発生・余裕F・ダメージ.
      const head = el('div', { class: 'lhead' }, el('span', { class: 'lname' }, '技名'),
        ['発生', '余裕F', 'ダメージ'].map((t, i) => el('span', { class: 'lk' + (i === 1 ? ' q' : '') + (t.length > 3 ? ' small' : '') }, t)));
      const ul = el('ul', { class: 'mlist v2' }, list.map((x) => el('li', {},
        el('button', { type: 'button', class: 'main', 'aria-label': `${x.move.name}（詳細を開く）`, onclick: () => openDetail(x.move.id, nav) },
          el('span', { class: 'lname' }, el('span', { class: 'nm' }, x.move.name), x.use !== 'normal' ? el('span', { class: 'ch' }, USAGE_SHORT[x.use]) : null),
          el('span', { class: 'lv' }, renderCell('startup', x.move)),
          el('span', { class: 'lv q' }, `${x.spare}F`),
          el('span', { class: 'lv' + (renderCell('damage', x.move).textContent.length > 4 ? ' long' : '') }, renderCell('damage', x.move))))));
      for (const x of [head, ul]) x.style.setProperty('--n', '3');
      out.append(el('div', { class: 'rview' }, head, ul));
    } else {
      out.append(el('div', { class: 'tw' }, el('table', { class: 'grid' },
        el('colgroup', {}, ['26%', '9%', '9%', '12%', '12%', '16%', '16%'].map((w) => el('col', { style: { width: w } }))),
        el('thead', {}, el('tr', {}, ['技名', '発生', '余裕F', 'ダメージ', 'キャンセル', '出し方', '分類'].map((t, i) => el('th', { scope: 'col', class: i >= 1 && i <= 3 ? 'r' : '' }, t)))),
        el('tbody', {}, list.map((x) => el('tr', { dataset: { id: x.move.id } },
          el('td', {}, el('button', { type: 'button', class: 'mv', onclick: () => openDetail(x.move.id, nav) }, x.move.name)),
          el('td', { class: 'r' }, renderCell('startup', x.move)),
          el('td', { class: 'r' }, el('span', { class: 'v' }, `${x.spare}`)),
          el('td', { class: 'r' }, renderCell('damage', x.move)),
          el('td', {}, renderCell('cancel', x.move)),
          el('td', {}, el('span', { class: 'use ' + x.use, title: USAGE[x.use] }, USAGE_SHORT[x.use])),
          el('td', {}, el('span', { class: 'v t' }, x.move.cat))))))));
    }
    out.append(el('p', { class: 'note' }, 'フレーム上の候補です。届く距離・押し戻し・攻撃判定・相手のしゃがみ／立ち状態は考えていません。発生が※付きの技や、範囲・複数の値の発生は、上のチェックを入れない限り候補に入れません。'));
    save(push);
  }

  main.append(el('div', { class: 'pagehead' }, el('h1', {}, '確定反撃の候補')),
    el('div', { class: 'steps' }, stepA, stepB), premise, out);
  drawA(); drawB(); calc(false);
}
