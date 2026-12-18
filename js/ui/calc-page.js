// Page: フレーム計算・分析
import { stringGap, interruptResult, meatyAdvantage, okizeme, pickValue, fmtSigned } from '../calc.js';
import { el, clear, App, charName, movePicker, acquiredChars } from './common.js';
import { openDetail } from './detail.js';
import { copyUrl } from './search.js';

const num = (s) => {
  const n = Number(String(s ?? '').replace(/[－−]/g, '-').trim());
  return String(s ?? '').trim() !== '' && Number.isInteger(n) ? n : null;
};

function moveLink(m) {
  return el('button', { type: 'button', class: 'linkbtn', onclick: () => openDetail(m.id) }, `${charName(m.ch)}「${m.name}」`);
}

function valueOf(m, key) {
  const v = pickValue(m.f[key], 'only');
  if (!v || m.f[key].a) return null;
  return v.value;
}

function numInput(st, key, placeholder, onChange) {
  const i = el('input', { type: 'text', inputmode: 'numeric', class: 'num', value: st[key] ?? '', placeholder, 'aria-label': placeholder });
  i.addEventListener('input', () => { st[key] = i.value; onChange(); });
  return i;
}

function sel(options, value, onChange, label) {
  const s = el('select', { 'aria-label': label }, options.map(([v, t]) => el('option', { value: v, selected: v === value }, t)));
  s.addEventListener('change', () => onChange(s.value));
  return s;
}

function fastestList(charId, limit, pred) {
  return (App.byChar[charId] || [])
    .filter((m) => m.f.startup.k === 'num' && !m.f.startup.a && m.cat !== '共通システム' && pred(m.f.startup.v[0]))
    .sort((a, b) => a.f.startup.v[0] - b.f.startup.v[0])
    .slice(0, limit);
}

export function renderCalc(main, urlState, nav) {
  const first = acquiredChars()[0].id;
  const st = Object.assign({
    aCh: first, a: null, aSide: 'guard', aAdv: '', bCh: first, b: null, bSt: '', dCh: first,
    xCh: first, x: null, yCh: first, y: null, xyAdv: '0',
    mCh: first, m: null,
    kda: '', w1: null, w1Ch: first, w2: null, w2Ch: first, wMan: '0', oCh: first, o: null,
  }, urlState || {});
  const save = () => nav.replace('calc', null, st, false);
  const redraw = () => { drawAll(); save(); };

  // ---- A. 連係・フレームトラップ・暴れ
  const aOut = el('div', { class: 'calcbox' });
  const secA = el('section', { class: 'calc' },
    el('h2', {}, '連係の隙間・フレームトラップ・暴れの成立'),
    el('div', { class: 'frow' }, movePicker({ charId: st.aCh, moveId: st.a, label: '1つ目の技：', onChange: (id, ch) => { st.a = id; st.aCh = ch; redraw(); } })),
    el('div', { class: 'frow' }, el('span', { class: 'plabel' }, '状況：'),
      sel([['guard', 'ガードされた'], ['hit', 'ヒットした'], ['manual', '硬直差を手入力']], st.aSide, (v) => { st.aSide = v; redraw(); }, '状況'),
      numInput(st, 'aAdv', '硬直差', redraw)),
    el('div', { class: 'frow' }, movePicker({ charId: st.bCh, moveId: st.b, label: '2つ目の技：', onChange: (id, ch) => { st.b = id; st.bCh = ch; redraw(); } }),
      el('span', {}, ' または発生を手入力 '), numInput(st, 'bSt', '発生', redraw)),
    el('div', { class: 'frow' }, el('span', { class: 'plabel' }, '相手キャラ：'),
      sel(acquiredChars().map((c) => [c.id, c.name]), st.dCh, (v) => { st.dCh = v; redraw(); }, '相手キャラ')),
    aOut);

  function drawA() {
    clear(aOut);
    let adv = null, advSrc = '';
    if (st.aSide === 'manual') { adv = num(st.aAdv); advSrc = '手入力'; }
    else if (st.a) {
      const m = App.byId[st.a];
      const key = st.aSide === 'hit' ? 'hit' : 'guard';
      adv = valueOf(m, key);
      advSrc = [moveLink(m), `の${st.aSide === 'hit' ? 'ヒット' : 'ガード'}硬直差（公式表記「${m.raw[key === 'hit' ? 'hit_advantage' : 'guard_advantage'] || '空欄'}」）`];
      if (adv === null) { aOut.append(el('p', {}, advSrc, ' は単一の数値でないため計算に使えません。手入力してください。')); return; }
    }
    let sB = num(st.bSt), bSrc = '手入力';
    if (sB === null && st.b) {
      const m = App.byId[st.b];
      sB = valueOf(m, 'startup');
      bSrc = [moveLink(m), `の発生（公式表記「${m.raw.startup || '空欄'}」）`];
      if (sB === null) { aOut.append(el('p', {}, bSrc, ' は単一の数値でないため計算に使えません。')); return; }
    }
    if (adv === null || sB === null) { aOut.append(el('p', { class: 'empty' }, '1つ目の技（または硬直差）と2つ目の技（または発生）を指定してください。')); return; }
    const g = stringGap(adv, sB);
    const onHit = st.aSide === 'hit';
    let verdict;
    if (g.tight) verdict = onHit ? 'つながります（連続ヒット）' : '連続ガードです（暴れでは割り込めません）';
    else if (g.gap === 0) verdict = '隙間0F：攻撃で割り込める技はありません（発生1Fの技なら相打ち）';
    else verdict = `隙間 ${g.gap}F：発生${g.gap}F以下の技で割り込まれ、発生${g.gap + 1}Fの技とは相打ちです`;
    aOut.append(
      el('div', {}, '使用した値：硬直差 ', fmtSigned(adv), '（', advSrc, '）、次の技の発生 ', String(sB), '（', bSrc, '）'),
      el('div', { class: 'big' }, verdict),
      el('div', { class: 'formula' }, g.formula));
    if (!g.tight) {
      const beats = fastestList(st.dCh, 50, (s) => s <= g.gap);
      const trades = fastestList(st.dCh, 50, (s) => s === g.gap + 1);
      aOut.append(el('div', {}, `${charName(st.dCh)}の割り込みに使える技（発生 ${g.gap}F 以下）：`,
        beats.length ? el('ul', { class: 'mlist' }, beats.map((m) => el('li', {}, moveLink(m), ` 発生${m.f.startup.v[0]}`))) : ' なし'),
        el('div', {}, `相打ちになる技（発生 ${g.gap + 1}F）：`,
          trades.length ? el('ul', { class: 'mlist' }, trades.map((m) => el('li', {}, moveLink(m)))) : ' なし'));
    }
    aOut.append(el('p', { class: 'note' }, '前提：公式の硬直差は持続1F目で当てた値。2つ目の技は最速で出し、相手も最速で出すとして計算。間合い・攻撃判定・無敵・ジャンプやバックステップでの回避・ヒットストップの扱いは考えていません。'));
  }

  // ---- B. 発生比較
  const bOut = el('div', { class: 'calcbox' });
  const secB = el('section', { class: 'calc' },
    el('h2', {}, '技同士の発生比較'),
    el('div', { class: 'frow' }, movePicker({ charId: st.xCh, moveId: st.x, label: '自分の技：', onChange: (id, ch) => { st.x = id; st.xCh = ch; redraw(); } })),
    el('div', { class: 'frow' }, movePicker({ charId: st.yCh, moveId: st.y, label: '相手の技：', onChange: (id, ch) => { st.y = id; st.yCh = ch; redraw(); } })),
    el('div', { class: 'frow' }, el('span', { class: 'plabel' }, '自分側の有利F：'), numInput(st, 'xyAdv', '有利F（同時なら0）', redraw)),
    bOut);
  function drawB() {
    clear(bOut);
    if (!st.x || !st.y) { bOut.append(el('p', { class: 'empty' }, '2つの技を選んでください。')); return; }
    const mx = App.byId[st.x], my = App.byId[st.y];
    const sx = valueOf(mx, 'startup'), sy = valueOf(my, 'startup');
    const adv = num(st.xyAdv) ?? 0;
    if (sx === null || sy === null) { bOut.append(el('p', {}, '発生が単一の数値でない技は比較できません。')); return; }
    // From the opponent's side: the opponent is at -adv. My move active at frame sx; opponent's at adv + sy.
    const r = interruptResult(adv, sx, sy);
    const label = r.result === 'attacker' ? '自分の技が先に当たります' : r.result === 'trade' ? '同時（相打ち）です' : '相手の技が先に当たります';
    bOut.append(el('div', {}, moveLink(mx), ` 発生${sx} ／ `, moveLink(my), ` 発生${sy} ／ 自分側の有利 ${fmtSigned(adv)}F`),
      el('div', { class: 'big' }, label), el('div', { class: 'formula' }, r.formula),
      el('p', { class: 'note' }, '攻撃判定が出るフレームだけの比較です。判定の強さ・届く距離・無敵は考えていません。'));
  }

  // ---- C. 持続当て
  const cOut = el('div', { class: 'calcbox' });
  const secC = el('section', { class: 'calc' },
    el('h2', {}, '持続当てによる硬直差の変化'),
    el('div', { class: 'frow' }, movePicker({ charId: st.mCh, moveId: st.m, label: '技：', onChange: (id, ch) => { st.m = id; st.mCh = ch; redraw(); } })),
    cOut);
  function drawC() {
    clear(cOut);
    if (!st.m) { cOut.append(el('p', { class: 'empty' }, '技を選んでください。')); return; }
    const m = App.byId[st.m];
    if (m.act.unverified) { cOut.append(el('p', {}, '持続の詳細が未取得のため計算できません。')); return; }
    if (!m.act.iv || m.act.iv.length !== 1) { cOut.append(el('p', {}, `持続（公式表記「${m.raw.active || '空欄'}」）が1つの連続した区間ではないため計算しません。多段技は段ごとの硬直差が公式表にありません。`)); return; }
    const [a, b] = m.act.iv[0];
    const gv = valueOf(m, 'guard'), hv = valueOf(m, 'hit');
    if (gv === null && hv === null) { cOut.append(el('p', {}, 'ヒット・ガードの硬直差が単一の数値でないため計算できません。')); return; }
    const rows = [];
    for (let k = 1; k <= b - a + 1; k++) {
      const g = gv === null ? null : meatyAdvantage(gv, a, b, k);
      const h = hv === null ? null : meatyAdvantage(hv, a, b, k);
      rows.push(el('tr', {}, el('td', {}, `${k}F目（技の${a + k - 1}F目）`), el('td', {}, g ? fmtSigned(g.adv) : '—'), el('td', {}, h ? fmtSigned(h.adv) : (m.raw.hit_advantage || '—'))));
    }
    cOut.append(el('div', {}, moveLink(m), ` 持続 ${a}-${b}（${b - a + 1}F）・ガード ${m.raw.guard_advantage || '空欄'}・ヒット ${m.raw.hit_advantage || '空欄'}`),
      el('table', { class: 'grid small' }, el('thead', {}, el('tr', {}, el('th', {}, '当たった持続'), el('th', {}, 'ガード硬直差'), el('th', {}, 'ヒット硬直差'))), el('tbody', {}, rows)),
      el('div', { class: 'formula' }, '計算式：持続k F目で当てたときの硬直差 = 公式の硬直差 + (k − 1)'),
      el('p', { class: 'note' }, '前提：公式の硬直差は持続1F目で当てた値。ヒット時「D」（ダウン）の技はヒット側を計算しません。'));
  }

  // ---- D. 起き攻め
  const dOut = el('div', { class: 'calcbox' });
  const wSel = (key, chKey, label) => movePicker({ charId: st[chKey], moveId: st[key], label, onChange: (id, ch) => { st[key] = id; st[chKey] = ch; redraw(); } });
  const secD = el('section', { class: 'calc' },
    el('h2', {}, '起き攻めのフレーム計算'),
    el('p', { class: 'note' }, 'ダウンを奪った後の有利フレーム（起き攻めの猶予）は公式表に数値がない（ヒット時「D」のみ）ため、手入力してください。'),
    el('div', { class: 'frow' }, el('span', { class: 'plabel' }, 'ダウン後の有利F：'), numInput(st, 'kda', '例 30', redraw)),
    el('div', { class: 'frow' }, wSel('w1', 'w1Ch', '空振り・移動1：')),
    el('div', { class: 'frow' }, wSel('w2', 'w2Ch', '空振り・移動2：')),
    el('div', { class: 'frow' }, el('span', { class: 'plabel' }, 'その他の経過F：'), numInput(st, 'wMan', '0', redraw)),
    el('div', { class: 'frow' }, movePicker({ charId: st.oCh, moveId: st.o, label: '重ねる技：', onChange: (id, ch) => { st.o = id; st.oCh = ch; redraw(); } })),
    dOut);
  function drawD() {
    clear(dOut);
    const kda = num(st.kda);
    if (kda === null) { dOut.append(el('p', { class: 'empty' }, 'ダウン後の有利Fを入力してください。')); return; }
    let whiff = num(st.wMan) ?? 0;
    const used = [];
    for (const k of ['w1', 'w2']) {
      if (!st[k]) continue;
      const m = App.byId[st[k]];
      if (!m.total) { dOut.append(el('p', {}, moveLink(m), ' は全体フレームが公式表にも計算値にもないため使えません。その他の経過Fに手入力してください。')); return; }
      whiff += m.total.v;
      used.push([moveLink(m), ` 全体${m.total.v}F（${m.total.src === 'official' ? '公式' : '計算値'}）`]);
    }
    if (!st.o) { dOut.append(el('p', { class: 'empty' }, '重ねる技を選んでください。')); return; }
    const o = App.byId[st.o];
    if (!o.act.iv || o.act.unverified) { dOut.append(el('p', {}, moveLink(o), ' は持続区間が数値で分からないため計算できません。')); return; }
    const r = okizeme(kda, whiff, o.act.first, o.act.last);
    dOut.append(el('div', {}, `ダウン後の有利 ${kda}F（手入力）・経過 ${whiff}F`, used.length ? ['（', used, '）'] : '', '・', moveLink(o), ` 持続 ${o.raw.active}`),
      el('div', { class: 'big' }, r.note), el('div', { class: 'formula' }, r.formula));
    if (r.status === 'meaty') {
      const gv = valueOf(o, 'guard'), hv = valueOf(o, 'hit');
      dOut.append(el('div', {}, `持続当て後の硬直差：ガード ${gv === null ? '—' : fmtSigned(gv + r.k - 1)}・ヒット ${hv === null ? (o.raw.hit_advantage || '—') : fmtSigned(hv + r.k - 1)}`));
    }
    dOut.append(el('p', { class: 'note' }, '前提：相手は「ダウン後の有利F + 1」F目から動ける。移動技の全体フレームが公式の「全体」表記でない場合は計算値（持続終了F＋硬直）です。持続区間が複数ある技は、最初の攻撃判定から最後の攻撃判定までを1つの区間として扱っています。'));
  }

  main.append(el('div', { class: 'pagehead' }, el('h1', {}, 'フレーム計算・分析'), el('button', { type: 'button', onclick: (e) => copyUrl(e.target) }, 'URLをコピー')),
    el('p', { class: 'note' }, 'フレームは1から数えます。硬直差は攻め側から見た値（+は有利）。各結果に計算式と使った値を表示します。'),
    el('div', { class: 'calcgrid' }, secA, secB, secC, secD),
    el('section', { class: 'calc' }, el('h2', {}, 'データが足りず計算していないもの'),
      el('ul', {},
        el('li', {}, 'ガード硬直時間・ヒット硬直時間：公式表にない。ヒットストップや硬直差の測り方の前提が必要で、表の値からは正確に出せません。'),
        el('li', {}, 'ダウン後の有利F（起き攻めの猶予）：公式表はヒット時「D」のみ。上の起き攻め計算は手入力です。'),
        el('li', {}, 'キャンセルできるタイミング（何F目から可能か）：備考に書かれた技以外は表にない。'),
        el('li', {}, '押し戻し・間合い・攻撃判定の大きさ：公式表にない。確定反撃や連係が実際に届くかは判定できません。'),
        el('li', {}, '多段技の段ごとの硬直差：公式表は技全体の値のみ。'))));

  function drawAll() { drawA(); drawB(); drawC(); drawD(); }
  drawAll();
  save();
}
