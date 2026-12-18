// Page: フレーム計算 — four calculators in tabs. Each shows the result first, then the values used, the formula and the premises.
// Unknown values are never treated as 0: a missing value turns into a request for that input.
import { stringGap, interruptResult, meatyAdvantage, okizeme, fmtSigned, usageClass } from '../calc.js';
import { el, clear, App, charName, acquiredChars, parseIntInput, intInput, seg, copyUrl } from './common.js';
import { movePickButton } from './pop.js';
import { openDetail } from './detail.js';

const TABS = [['gap', '連係・暴れ'], ['race', '発生比較'], ['meaty', '持続当て'], ['oki', '起き攻め']];
const NORMAL_USE = new Set(['normal', 'cond', 'unknown']);

const single = (m, key) => {
  const v = m && m.f[key];
  return v && v.k === 'num' && !v.a ? v.v[0] : null;
};
const moveName = (m) => `${charName(m.ch)}「${m.name}」`;
const link = (m, nav) => el('button', { type: 'button', class: 'btn sm quiet', onclick: () => openDetail(m.id, nav) }, moveName(m));

function fld(label, ...ctrl) { return el('div', { class: 'fld' }, el('span', { class: 'label' }, label), el('div', { class: 'row' }, ...ctrl)); }

function resultBox({ verdict, tone, used, formula, extra, premises, need }) {
  const box = el('div', { class: 'result', role: 'status', 'aria-live': 'polite' });
  if (need) {
    box.append(el('div', { class: 'verdict' }, '入力が足りません'), el('ul', { class: 'premises' }, need.map((t) => el('li', {}, t))));
    return box;
  }
  box.append(el('div', { class: 'verdict' + (tone ? ' ' + tone : '') }, verdict));
  if (used) box.append(el('div', { class: 'used' }, el('span', { class: 'label' }, '使った値　'), used));
  if (formula) box.append(el('div', { class: 'formula' }, formula));
  if (extra) box.append(...[extra].flat().filter(Boolean));
  if (premises) box.append(el('ul', { class: 'premises' }, premises.map((t) => el('li', {}, t))));
  return box;
}

// 1F timeline. rows: [{label, cells: (frame) => class | null}]; frames with no known state are left blank.
function timeline(n, rows, legend, caption) {
  const N = Math.min(Math.max(n, 1), 60);
  const sc = el('div', { class: 'tlscroll' },
    el('table', { 'aria-label': caption },
      el('thead', {}, el('tr', {}, el('th', {}, 'F'), Array.from({ length: N }, (_, i) => el('td', {}, (i + 1) % 5 === 0 || i === 0 ? String(i + 1) : '')))),
      el('tbody', {}, rows.map((r) => el('tr', {}, el('th', { scope: 'row' }, r.label),
        Array.from({ length: N }, (_, i) => { const c = r.cells(i + 1); return el('td', { class: c || '', title: c ? `${r.label} ${i + 1}F目：${legend[c] || ''}` : `${i + 1}F目` }); }))))));
  const wrap = el('div', { class: 'timeline' }, sc,
    el('div', { class: 'legend' }, Object.entries(legend).map(([c, t]) => el('span', {}, el('i', { class: c }), t))),
    n > 60 ? el('p', { class: 'note' }, '60F目までを表示しています。') : null);
  // When the frames that matter are past the visible width (narrow screens), start the scroll there.
  setTimeout(() => {
    const cell = sc.querySelector('tbody td.f-act');
    if (!cell || !sc.isConnected) return;
    const right = cell.offsetLeft + cell.offsetWidth;
    if (right > sc.clientWidth) sc.scrollLeft = Math.max(0, cell.offsetLeft - 120);
  }, 0);
  return wrap;
}

function fastest(charId, pred) {
  return (App.byChar[charId] || []).filter((m) => m.cat !== '共通システム' && NORMAL_USE.has(usageClass(m)) && single(m, 'startup') !== null && pred(single(m, 'startup')))
    .sort((a, b) => single(a, 'startup') - single(b, 'startup') || a.row - b.row);
}

export function renderCalc(main, urlSt, nav) {
  const first = acquiredChars()[0].id;
  const st = Object.assign({
    tab: 'gap', aCh: first, a: null, aSide: 'guard', aAdv: '', bCh: first, b: null, bSt: '', dCh: first,
    xCh: first, x: null, yCh: first, y: null, xyAdv: '0', mCh: first, m: null,
    kda: '', w1: null, w1Ch: first, w2: null, w2Ch: first, wMan: '0', oCh: first, o: null,
  }, urlSt || {});
  if (!TABS.some(([k]) => k === st.tab)) st.tab = 'gap';
  for (const k of ['a', 'b', 'x', 'y', 'm', 'w1', 'w2', 'o']) if (st[k] && !App.byId[st[k]]) st[k] = null;
  const save = (push) => nav.replace('calc', null, st, push);

  const tabBox = el('div', { class: 'ctabs' });
  const body = el('div');
  function drawTabs() {
    clear(tabBox).append(el('div', { class: 'seg', role: 'tablist', 'aria-label': '計算の種類' }, TABS.map(([k, t]) =>
      el('button', { type: 'button', role: 'tab', 'aria-selected': String(st.tab === k), 'aria-pressed': String(st.tab === k), onclick: () => { st.tab = k; drawTabs(); draw(true); } }, t))));
  }

  const pick = (key, chKey, label, placeholder) => movePickButton({ moveId: st[key], charId: st[chKey], label, placeholder,
    onPick: (id, ch) => { st[key] = id; st[chKey] = ch; draw(true); } });
  const num = (key, label, placeholder, signed = true) => intInput({ value: st[key], label, placeholder, signed, onInput: (v) => { st[key] = v; drawResult(); save(false); } }).parts;

  let resultHost = null;
  let drawResult = () => {};

  function draw(push) {
    clear(body);
    resultHost = el('div');
    let inputs;
    if (st.tab === 'gap') {
      inputs = [
        fld('1つ目の技', pick('a', 'aCh', '1つ目の技', '技を選ぶ')),
        fld('状況', seg([['guard', 'ガードされた'], ['hit', 'ヒットした'], ['manual', '硬直差を入力']], st.aSide, (v) => { st.aSide = v; draw(true); }, '状況')),
        st.aSide === 'manual' ? fld('1つ目の技の後の硬直差（攻め側から見た値）', ...num('aAdv', '硬直差', '例 +2'), 'F') : null,
        fld('2つ目の技', pick('b', 'bCh', '2つ目の技', '技を選ぶ')),
        fld('または2つ目の技の発生を入力（入力するとこちらを使います）', ...num('bSt', '2つ目の技の発生', '例 5', false), 'F'),
        fld('割り込みを調べる相手キャラ', (() => { const s = el('select', { 'aria-label': '相手キャラ' }, acquiredChars().map((c) => el('option', { value: c.id, selected: c.id === st.dCh }, c.name))); s.addEventListener('change', () => { st.dCh = s.value; drawResult(); save(true); }); return s; })()),
      ];
      drawResult = () => clear(resultHost).append(gapResult());
    } else if (st.tab === 'race') {
      inputs = [fld('自分の技', pick('x', 'xCh', '自分の技', '技を選ぶ')), fld('相手の技', pick('y', 'yCh', '相手の技', '技を選ぶ')),
        fld('自分側の有利F（同時に出すなら0）', ...num('xyAdv', '自分側の有利F', '0'), 'F')];
      drawResult = () => clear(resultHost).append(raceResult());
    } else if (st.tab === 'meaty') {
      inputs = [fld('技', pick('m', 'mCh', '持続当てする技', '技を選ぶ'))];
      drawResult = () => clear(resultHost).append(meatyResult());
    } else {
      inputs = [
        fld('ダウン後の有利F（公式表にないため手入力）', ...num('kda', 'ダウン後の有利F', '例 30'), 'F'),
        fld('空振り・移動 1', pick('w1', 'w1Ch', '空振り・移動 1', '使わない'), st.w1 ? el('button', { type: 'button', class: 'btn sm quiet', onclick: () => { st.w1 = null; draw(true); } }, '外す') : null),
        fld('空振り・移動 2', pick('w2', 'w2Ch', '空振り・移動 2', '使わない'), st.w2 ? el('button', { type: 'button', class: 'btn sm quiet', onclick: () => { st.w2 = null; draw(true); } }, '外す') : null),
        fld('その他の経過F', ...num('wMan', 'その他の経過F', '0', false), 'F'),
        fld('重ねる技', pick('o', 'oCh', '重ねる技', '技を選ぶ')),
      ];
      drawResult = () => clear(resultHost).append(okiResult());
    }
    // Phones: the conclusion stays in sight above the inputs; a tap jumps to the full result.
    const peek = el('button', { type: 'button', class: 'calcpeek phoneonly', 'aria-label': '結果へ移動', onclick: () => resultHost.scrollIntoView({ block: 'start' }) });
    body.append(peek, el('div', { class: 'calcgrid' }, el('section', { class: 'calcin', 'aria-label': '入力' }, inputs), el('section', { 'aria-label': '結果' }, resultHost)));
    const inner = drawResult;
    drawResult = () => {
      inner();
      const v = resultHost.querySelector('.verdict');
      clear(peek).append(el('span', { class: 'pv ' + (v ? v.className.replace('verdict', '') : '') }, v ? v.textContent : ''), el('span', { class: 'go' }, '結果 ↓'));
    };
    drawResult();
    save(push);
  }

  // ---------- 連係・暴れ ----------
  function gapResult() {
    const need = [];
    let adv = null, advUsed = null;
    if (st.aSide === 'manual') {
      const p = parseIntInput(st.aAdv);
      if (p.empty) need.push('1つ目の技の後の硬直差を入力してください。');
      else if (!p.ok) need.push(p.msg);
      else { adv = p.n; advUsed = `硬直差 ${fmtSigned(adv)}F（手入力）`; }
    } else if (!st.a) need.push('1つ目の技を選んでください（または「硬直差を入力」）。');
    else {
      const m = App.byId[st.a];
      const key = st.aSide === 'hit' ? 'hit' : 'guard';
      const raw = m.raw[key === 'hit' ? 'hit_advantage' : 'guard_advantage'];
      adv = single(m, key);
      if (adv === null) need.push(`${moveName(m)}の${key === 'hit' ? 'ヒット' : 'ガード'}硬直差は「${raw || '空欄'}」で、1つの数値ではないため使えません。「硬直差を入力」で値を指定してください。`);
      else advUsed = `${moveName(m)}の${key === 'hit' ? 'ヒット' : 'ガード'}硬直差 ${fmtSigned(adv)}F（公式表記「${raw}」）`;
    }
    let sB = null, bUsed = null;
    const pb = parseIntInput(st.bSt);
    if (pb.ok) {
      if (pb.n < 1) need.push('発生は1以上で入力してください。');
      else { sB = pb.n; bUsed = `2つ目の技の発生 ${sB}F（手入力）`; }
    } else if (!pb.empty) need.push(pb.msg);
    else if (!st.b) need.push('2つ目の技を選ぶか、発生を入力してください。');
    else {
      const m = App.byId[st.b];
      sB = single(m, 'startup');
      if (sB === null) need.push(`${moveName(m)}の発生は「${m.raw.startup || '空欄'}」で、1つの数値ではないため使えません。発生を入力してください。`);
      else bUsed = `${moveName(m)}の発生 ${sB}F`;
    }
    if (need.length) return resultBox({ need });
    const g = stringGap(adv, sB);
    const onHit = st.aSide === 'hit';
    let verdict, tone;
    if (g.tight) { verdict = onHit ? 'つながります（連続ヒット）' : '連続ガードです（暴れで割り込めません）'; tone = 'good'; }
    else if (g.gap === 0) { verdict = '隙間 0F：割り込める技はありません（発生1Fの技とは相打ち）'; tone = 'good'; }
    else { verdict = `隙間 ${g.gap}F：発生${g.gap}F以下の技で割り込まれます`; tone = 'bad'; }
    let extra = null;
    if (!g.tight) {
      const beats = fastest(st.dCh, (s) => s <= g.gap);
      const trades = fastest(st.dCh, (s) => s === g.gap + 1);
      extra = el('div', {},
        el('h3', {}, `${charName(st.dCh)}が割り込みに使える技（発生${g.gap}F以下）：${beats.length}件`),
        beats.length ? el('div', { class: 'mvgrid' }, beats.slice(0, 20).map((m) => el('span', {}, link(m, nav), el('span', { class: 'num' }, `発生${single(m, 'startup')}`)))) : el('p', { class: 'note' }, 'ありません'),
        beats.length > 20 ? el('p', { class: 'note' }, `発生の早い順に20件を表示しています（全${beats.length}件）。`) : null,
        el('h3', {}, `相打ちになる技（発生${g.gap + 1}F）：${trades.length}件`),
        trades.length ? el('div', { class: 'mvgrid' }, trades.slice(0, 20).map((m) => el('span', {}, link(m, nav)))) : el('p', { class: 'note' }, 'ありません'),
        trades.length > 20 ? el('p', { class: 'note' }, `20件を表示しています（全${trades.length}件）。`) : null,
        el('p', { class: 'note' }, '通常状態から出せる技だけを挙げています（ジャンプ中・派生などは除外）。'));
    }
    const N = Math.max(sB, adv + 1) + 3;
    const tl = timeline(N, [
      { label: '攻め側', cells: (f) => (f === sB ? 'f-act' : f < sB ? 'f-busy' : null) },
      { label: '守り側', cells: (f) => (f <= adv ? 'f-busy' : 'f-free') },
    ], { 'f-busy': '動けない／発生前', 'f-act': '攻撃判定が出る', 'f-free': '動ける' }, '連係のフレーム表');
    return resultBox({ verdict, tone, used: [advUsed, '・', bUsed], formula: g.formula, extra: [extra, tl].filter(Boolean),
      premises: ['硬直差は1つ目の技を持続1F目で当てたときの公式値です。', '2つ目の技も相手の技も最速で出すとして計算しています。',
        '1F目は攻め側が動けるようになった最初のフレームです。', '間合い・攻撃判定・無敵・ジャンプやバックステップでの回避は考えていません。'] });
  }

  // ---------- 発生比較 ----------
  function raceResult() {
    const need = [];
    const mx = st.x ? App.byId[st.x] : null, my = st.y ? App.byId[st.y] : null;
    if (!mx) need.push('自分の技を選んでください。');
    if (!my) need.push('相手の技を選んでください。');
    const p = parseIntInput(st.xyAdv);
    if (!p.ok && !p.empty) need.push(p.msg);
    const sx = mx ? single(mx, 'startup') : null, sy = my ? single(my, 'startup') : null;
    if (mx && sx === null) need.push(`${moveName(mx)}の発生は「${mx.raw.startup || '空欄'}」で、比べられません。`);
    if (my && sy === null) need.push(`${moveName(my)}の発生は「${my.raw.startup || '空欄'}」で、比べられません。`);
    if (need.length) return resultBox({ need });
    const adv = p.ok ? p.n : 0;
    const r = interruptResult(adv, sx, sy);
    const verdict = r.result === 'attacker' ? `自分の技が ${r.tD - r.tA}F 先に当たります` : r.result === 'trade' ? '同時に当たります（相打ち）' : `相手の技が ${r.tA - r.tD}F 先に当たります`;
    const tl = timeline(Math.max(r.tA, r.tD) + 2, [
      { label: '自分', cells: (f) => (f === r.tA ? 'f-act' : f < r.tA ? 'f-busy' : null) },
      { label: '相手', cells: (f) => (f === r.tD ? 'f-act' : f < r.tD ? 'f-busy' : null) },
    ], { 'f-busy': '発生前', 'f-act': '攻撃判定が出る' }, '発生比較のフレーム表');
    return resultBox({ verdict, tone: r.result === 'attacker' ? 'good' : r.result === 'trade' ? '' : 'bad',
      used: `${moveName(mx)} 発生${sx}F・${moveName(my)} 発生${sy}F・自分側の有利 ${fmtSigned(adv)}F${p.empty ? '（未入力のため0として計算）' : ''}`,
      formula: r.formula, extra: tl, premises: ['攻撃判定が出るフレームだけを比べています。判定の強さ・届く距離・無敵は考えていません。'] });
  }

  // ---------- 持続当て ----------
  function meatyResult() {
    if (!st.m) return resultBox({ need: ['技を選んでください。'] });
    const m = App.byId[st.m];
    if (m.act.unverified) return resultBox({ need: [`${moveName(m)}は持続の内訳が未取得のため計算できません。`] });
    if (!m.act.iv || m.act.iv.length !== 1) return resultBox({ need: [`${moveName(m)}の持続（公式表記「${m.raw.active || '空欄'}」）は1つの続いた区間ではないため計算しません。多段技は段ごとの硬直差が公式表にありません。`] });
    const [a, b] = m.act.iv[0];
    const gv = single(m, 'guard'), hv = single(m, 'hit');
    if (gv === null && hv === null) return resultBox({ need: [`${moveName(m)}のヒット・ガード硬直差（「${m.raw.hit_advantage || '空欄'}」「${m.raw.guard_advantage || '空欄'}」）が1つの数値ではないため計算できません。`] });
    const rows = [];
    for (let k = 1; k <= b - a + 1; k++) {
      const g = gv === null ? null : meatyAdvantage(gv, a, b, k);
      const h = hv === null ? null : meatyAdvantage(hv, a, b, k);
      rows.push(el('tr', {}, el('td', {}, `${k}F目（技の${a + k - 1}F目）`),
        el('td', { class: 'r' }, g ? fmtSigned(g.adv) : (m.raw.guard_advantage || '—')), el('td', { class: 'r' }, h ? fmtSigned(h.adv) : (m.raw.hit_advantage || '—'))));
    }
    const last = b - a + 1;
    return resultBox({ verdict: `持続${last}F目で当てるとガード ${gv === null ? '—' : fmtSigned(gv + last - 1)}F`,
      used: `${moveName(m)}：持続 ${a}-${b}F（${last}F）・ガード「${m.raw.guard_advantage || '空欄'}」・ヒット「${m.raw.hit_advantage || '空欄'}」`,
      formula: '持続 k F目で当てたときの硬直差 = 公式の硬直差 + (k − 1)',
      extra: el('table', { class: 'mtable' }, el('thead', {}, el('tr', {}, el('th', {}, '当てた持続'), el('th', { class: 'r' }, 'ガード'), el('th', { class: 'r' }, 'ヒット'))), el('tbody', {}, rows)),
      premises: ['公式の硬直差は持続1F目で当てた値とみなしています。', 'ヒット時「D」（ダウン）の技はヒット側を計算しません。'] });
  }

  // ---------- 起き攻め ----------
  function okiResult() {
    const need = [];
    const pk = parseIntInput(st.kda);
    if (pk.empty) need.push('ダウン後の有利Fを入力してください（公式表はヒット時「D」のみで、この値は載っていません）。');
    else if (!pk.ok) need.push(pk.msg);
    const pw = parseIntInput(st.wMan);
    if (!pw.ok && !pw.empty) need.push(pw.msg);
    let whiff = pw.ok ? pw.n : 0;
    const used = [];
    for (const k of ['w1', 'w2']) {
      if (!st[k]) continue;
      const m = App.byId[st[k]];
      if (!m.total) { need.push(`${moveName(m)}は全体フレームが公式表にも計算値にもないため使えません。「その他の経過F」に入力してください。`); continue; }
      whiff += m.total.v;
      used.push(`${moveName(m)} 全体${m.total.v}F（${m.total.src === 'official' ? '公式' : '計算値'}）`);
    }
    const o = st.o ? App.byId[st.o] : null;
    if (!o) need.push('重ねる技を選んでください。');
    else if (!o.act.iv || o.act.unverified) need.push(`${moveName(o)}は持続区間が数値で分からないため計算できません。`);
    if (need.length) return resultBox({ need });
    const kda = pk.n;
    const r = okizeme(kda, whiff, o.act.first, o.act.last);
    let after = null;
    if (r.status === 'meaty') {
      const gv = single(o, 'guard'), hv = single(o, 'hit');
      after = el('p', {}, `持続当て後の硬直差：ガード ${gv === null ? (o.raw.guard_advantage || '—') : fmtSigned(gv + r.k - 1) + 'F'}・ヒット ${hv === null ? (o.raw.hit_advantage || '—') : fmtSigned(hv + r.k - 1) + 'F'}`);
    }
    const tl = timeline(Math.max(r.to, r.wake) + 3, [
      { label: '自分', cells: (f) => (f <= whiff ? 'f-busy' : f >= r.from && f <= r.to ? 'f-act' : f < r.from ? 'f-busy' : null) },
      { label: '相手', cells: (f) => (f < r.wake ? 'f-busy' : 'f-free') },
    ], { 'f-busy': '動けない／発生前', 'f-act': '攻撃判定', 'f-free': '相手が動ける' }, '起き攻めのフレーム表');
    return resultBox({ verdict: r.note, tone: r.status === 'meaty' ? 'good' : 'bad',
      used: `ダウン後の有利 ${kda}F（手入力）・経過 ${whiff}F${used.length ? `（${used.join('、')}）` : ''}・${moveName(o)} 持続 ${o.raw.active}`,
      formula: r.formula, extra: [after, tl].filter(Boolean),
      premises: ['相手は「ダウン後の有利F + 1」F目から動けるとしています。', '全体フレームが公式の「全体」表記でない技は計算値（持続終了F＋硬直）を使います。',
        '持続区間が複数ある技は、最初から最後の攻撃判定までを1つの区間として扱っています。'] });
  }

  main.append(el('div', { class: 'pagehead' }, el('h1', {}, 'フレーム計算'), el('button', { type: 'button', class: 'btn sm quiet', onclick: (e) => copyUrl(e.currentTarget) }, 'URLをコピー')),
    tabBox, body,
    el('details', { class: 'more' }, el('summary', {}, 'データが足りず計算していないもの'),
      el('ul', { class: 'premises' },
        el('li', {}, 'ガード硬直時間・ヒット硬直時間：公式表になく、表の値から正確に出せません。'),
        el('li', {}, 'ダウン後の有利F：公式表はヒット時「D」のみのため、起き攻めは手入力です。'),
        el('li', {}, 'キャンセルできるタイミング（何F目から可能か）：備考に書かれた技以外は表にありません。'),
        el('li', {}, '押し戻し・間合い・攻撃判定の大きさ：公式表にありません。'),
        el('li', {}, '多段技の段ごとの硬直差：公式表は技全体の値のみです。'))));
  drawTabs();
  draw(false);
}
