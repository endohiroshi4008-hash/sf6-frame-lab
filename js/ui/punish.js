// Page: 確定反撃検索 (frame-wise punish candidates; never claimed as guaranteed in a real match)
import { CATEGORIES } from '../fields.js';
import { punishCandidates, pickValue, fmtSigned } from '../calc.js';
import { el, clear, App, charName, renderCell, movePicker, acquiredChars, renderCommand } from './common.js';
import { openDetail } from './detail.js';
import { nameTags } from '../fields.js';
import { copyUrl } from './search.js';

export function renderPunish(main, urlState, nav) {
  const first = acquiredChars()[0].id;
  const st = {
    opp: App.charById[urlState?.opp]?.status === 'acquired' ? urlState.opp : first,
    mv: App.byId[urlState?.mv] ? urlState.mv : null,
    me: App.charById[urlState?.me]?.status === 'acquired' ? urlState.me : first,
    how: ['only', 'min', 'max', 'manual'].includes(urlState?.how) ? urlState.how : 'only',
    manual: urlState?.manual ?? '',
    ann: !!urlState?.ann,
    cats: Array.isArray(urlState?.cats) ? urlState.cats : ['通常技', '特殊技', '必殺技', 'スーパーアーツ', '通常投げ'],
  };
  const save = () => nav.replace('punish', null, st, false);

  const oppPick = movePicker({ charId: st.opp, moveId: st.mv, label: '相手：', onChange: (id, ch) => { st.mv = id; st.opp = ch; draw(); save(); } });
  const meSel = el('select', { 'aria-label': '自分のキャラクター' });
  for (const c of acquiredChars()) meSel.append(el('option', { value: c.id, selected: c.id === st.me }, c.name));
  meSel.addEventListener('change', () => { st.me = meSel.value; draw(); save(); });
  const how = el('select', { 'aria-label': '使う硬直差' },
    el('option', { value: 'only', selected: st.how === 'only' }, '単一の数値のみ使う'),
    el('option', { value: 'min', selected: st.how === 'min' }, '範囲・複数値なら最も不利な値（最小値）'),
    el('option', { value: 'max', selected: st.how === 'max' }, '範囲・複数値なら最も有利な値（最大値）'),
    el('option', { value: 'manual', selected: st.how === 'manual' }, '硬直差を手入力'));
  how.addEventListener('change', () => { st.how = how.value; draw(); save(); });
  const manual = el('input', { type: 'text', inputmode: 'numeric', value: st.manual, class: 'num', placeholder: '例 -10', 'aria-label': '硬直差を手入力' });
  manual.addEventListener('input', () => { st.manual = manual.value; draw(); save(); });
  const ann = el('input', { type: 'checkbox', checked: st.ann });
  ann.addEventListener('change', () => { st.ann = ann.checked; draw(); save(); });
  const catBox = el('span', { class: 'chips' }, CATEGORIES.map((c) => {
    const cb = el('input', { type: 'checkbox', checked: st.cats.includes(c) });
    cb.addEventListener('change', () => { const s = new Set(st.cats); cb.checked ? s.add(c) : s.delete(c); st.cats = CATEGORIES.filter((x) => s.has(x)); draw(); save(); });
    return el('label', { class: 'chip' }, cb, c);
  }));

  const out = el('div');
  main.append(
    el('div', { class: 'pagehead' }, el('h1', {}, '確定反撃検索'), el('button', { type: 'button', onclick: (e) => copyUrl(e.target) }, 'URLをコピー')),
    el('div', { class: 'warnbox' }, el('p', {},
      'ここに出るのは「フレーム上の反撃候補」です。公式のガード硬直差と発生だけで判定しており、間合い・押し戻し・攻撃判定の届き・姿勢（しゃがみ等）・無敵・特殊な硬直状態は考えていません。実戦で確定するとは限りません。')),
    el('div', { class: 'form' },
      el('div', { class: 'frow' }, oppPick),
      el('div', { class: 'frow' }, el('span', { class: 'plabel' }, '硬直差：'), how, manual),
      el('div', { class: 'frow' }, el('span', { class: 'plabel' }, '自分：'), meSel, el('label', { class: 'chip', title: '※付きの発生（条件付き）も候補に含める' }, ann, '※付きの発生も含める')),
      el('div', { class: 'frow' }, el('span', { class: 'plabel' }, '分類：'), catBox)),
    out);

  function draw() {
    clear(out);
    manual.hidden = st.how !== 'manual';
    let adv = null, srcText = '';
    const opp = st.mv ? App.byId[st.mv] : null;
    if (st.how === 'manual') {
      const n = Number(String(st.manual).replace(/[－−]/g, '-'));
      if (st.manual !== '' && Number.isInteger(n)) { adv = n; srcText = '手入力'; }
    } else if (opp) {
      const g = pickValue(opp.f.guard, st.how);
      if (g && (!opp.f.guard.a || st.ann)) { adv = g.value; srcText = `${charName(opp.ch)}「${opp.name}」のガード硬直差（公式表記 ${opp.raw.guard_advantage}）${g.note ? '・' + g.note : ''}`; }
      else {
        out.append(el('p', { class: 'warnbox' }, `「${opp.name}」のガード硬直差は「${opp.raw.guard_advantage || '空欄'}」のため、` +
          (opp.f.guard.a ? '※付きの値です（条件は備考を参照）。「※付きの発生も含める」と同じく、使う場合は手入力してください。' :
            opp.f.guard.k === 'range' || opp.f.guard.k === 'multi' ? '範囲・複数の値です。上の「硬直差」で最小値か最大値を選んでください。' :
              'フレーム計算に使える数値がありません。')));
        return;
      }
    }
    if (adv === null) { out.append(el('p', { class: 'empty' }, '相手の技を選ぶか、硬直差を手入力してください。')); return; }
    const pool = (App.byChar[st.me] || []).filter((m) => st.cats.includes(m.cat));
    const res = punishCandidates(adv, pool, { excludeAnnotated: !st.ann });
    out.append(el('div', { class: 'calcbox' },
      el('div', {}, `使用した値：${srcText}`),
      el('div', { class: 'big' }, `硬直差 ${fmtSigned(adv)}F → 発生 ${res.window > 0 ? res.window : '-'}F 以下の技が候補`),
      el('div', { class: 'formula' }, `判定式：${res.formula}`)));
    if (!res.list.length) { out.append(el('p', { class: 'empty' }, res.window > 0 ? '条件に合う技はありません。' : 'ガード後に相手が不利ではないため、フレーム上の反撃はありません。')); return; }
    const rows = res.list.map(({ move: m, startup, spare }) => el('tr', {},
      el('td', { class: 'stick' }, el('button', { type: 'button', class: 'mvbtn', onclick: () => openDetail(m.id) }, m.name)),
      el('td', {}, renderCommand(m)),
      el('td', {}, renderCell('startup', m)),
      el('td', {}, String(spare)),
      el('td', {}, renderCell('damage', m)),
      el('td', {}, renderCell('cancel', m)),
      el('td', {}, nameTags(m).join('・')),
      el('td', {}, m.cat),
      el('td', { class: 'c-notes' }, renderCell('notes', m))));
    out.append(el('p', {}, `${charName(st.me)}：フレーム上の反撃候補 ${res.list.length} 件（発生が速い順）`),
      el('div', { class: 'tw' }, el('table', { class: 'grid fixedcols' },
        el('thead', {}, el('tr', {}, ['技名', 'コマンド', '発生', '余裕F', 'ダメージ', 'キャンセル', '技名の区分表記', '分類', '備考・特殊条件'].map((h, i) => el('th', { class: i === 0 ? 'stick' : '' }, h)))),
        el('tbody', {}, rows))),
      el('p', { class: 'note' }, '「技名の区分表記」は技名に書かれたSA1～3・CA・ODの文字です。必要なゲージの量は公式表の列にないため表示していません。OD技やSAに必要なゲージは各自で確認してください。'));
  }
  draw();
  save();
}
