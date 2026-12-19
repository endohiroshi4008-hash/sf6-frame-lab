// SF6 Frame Lab: screens. One question per screen, numbers only for the move the player picked.
import * as D from './data.js?v=20261219b';

const KEY = {
  me: 'sf6v3.me', vs: 'sf6v3.vs', side: 'sf6v3.side', pins: 'sf6v3.pins', fields: 'sf6v3.fields', theme: 'sf6v3.theme',
};
const FRAME_FIELDS = new Set(['startup', 'guard', 'hit', 'recovery', 'total']);

function load(k, def) {
  try { const v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch { return def; }
}
function save(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage may be blocked */ }
}

const st = {
  index: null,
  me: load(KEY.me, null),
  vs: load(KEY.vs, null),
  side: load(KEY.side, 'vs'),
  pins: load(KEY.pins, []),
  fields: load(KEY.fields, D.DEFAULT_FIELDS),
  query: '',
  skipMe: false,
  showAll: {},
};

const $view = document.getElementById('view');
const $tabs = document.getElementById('tabs');
const $bar = document.getElementById('matchbar');
const $sheet = document.getElementById('sheet');

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const minus = (t) => String(t).replace(/^-(?=\d)/, '−');
const moveHref = (m) => '#/move/' + encodeURIComponent(m.id);

// ---------- characters ----------

function charName(id) {
  const c = id && D.charById(st.index, id);
  return c ? c.name : '';
}
function charColor(id) {
  const i = st.index.chars.findIndex((c) => c.id === id);
  return `hsl(${Math.round((i * 137.508) % 360)} 75% 60%)`;
}
function usable(id) {
  const c = id && D.charById(st.index, id);
  return !!(c && c.available);
}

// ---------- routing ----------

function route() {
  const h = decodeURIComponent(location.hash.replace(/^#/, '')) || '/';
  let m;
  if ((m = h.match(/^\/move\/(.+)$/))) return { name: 'moves', move: st.index.byId.get(m[1]) || null };
  if (h === '/vs') return { name: 'vs' };
  if (h === '/pins') return { name: 'pins' };
  if (h === '/settings') return { name: 'settings' };
  return { name: 'moves', move: null };
}

const TABS = [
  { id: 'moves', href: '#/', label: '技', icon: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>' },
  { id: 'vs', href: '#/vs', label: '相手対策', icon: '<path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z"/>' },
  { id: 'pins', href: '#/pins', label: 'ピン', icon: '<path d="M9 3h6l-1 6 4 4H6l4-4zM12 13v8"/>' },
  { id: 'settings', href: '#/settings', label: '表示設定', icon: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>' },
];

function renderTabs(active) {
  $tabs.innerHTML = TABS.map((t) => `<a href="${t.href}" class="tab${t.id === active ? ' on' : ''}"${t.id === active ? ' aria-current="page"' : ''}>
    <svg viewBox="0 0 24 24" aria-hidden="true">${t.icon}</svg><span>${t.label}${t.id === 'pins' && st.pins.length ? `<b class="count">${st.pins.length}</b>` : ''}</span></a>`).join('');
}

function renderBar(r) {
  if (!st.vs && !st.me) { $bar.innerHTML = ''; $bar.hidden = true; return; }
  $bar.hidden = false;
  const onMoves = r.name === 'moves';
  const active = onMoves ? (r.move ? (perspective(r.move).mine ? 'me' : (r.move.ch === st.vs ? 'vs' : '')) : (st.side === 'me' && usable(st.me) ? 'me' : usable(st.vs) ? 'vs' : 'me')) : '';
  const slot = (key, label) => {
    const id = st[key];
    const main = onMoves && id
      ? `<button type="button" class="slot-main" data-act="side" data-side="${key}" aria-pressed="${active === key}">`
      : `<button type="button" class="slot-main" data-act="pick" data-slot="${key}">`;
    return `<div class="slot slot-${key}${active === key ? ' on' : ''}" style="--c:${id ? charColor(id) : 'var(--line)'}">
      ${main}<span class="slot-k">${label}${active === key ? '・表示中' : ''}</span><span class="slot-n">${id ? esc(charName(id)) : 'キャラを選ぶ'}</span></button>
      ${id ? `<button type="button" class="slot-edit" data-act="pick" data-slot="${key}" aria-label="${label}のキャラを変える">変更</button>` : ''}
    </div>`;
  };
  $bar.innerHTML = `<div class="bar-in">${slot('me', '自分')}<button type="button" class="swap" data-act="swap" aria-label="自分と相手を入れ替える" title="入れ替える">⇄</button>${slot('vs', '相手')}</div>`;
}

// ---------- character picker ----------

function charGrid(slot, { inline = false } = {}) {
  const current = st[slot];
  return `<div class="chargrid${inline ? ' inline' : ''}">${st.index.chars.map((c) => c.available
    ? `<button type="button" class="ch${c.id === current ? ' on' : ''}" data-act="setchar" data-slot="${slot}" data-id="${c.id}" style="--c:${charColor(c.id)}">${esc(c.name)}</button>`
    : `<button type="button" class="ch off" disabled style="--c:var(--line)">${esc(c.name)}<small>公式未公開</small></button>`).join('')}</div>`;
}

function openPicker(slot) {
  $sheet.innerHTML = `<div class="sheet-back" data-act="closesheet"></div>
    <div class="sheet-body" role="dialog" aria-modal="true" aria-label="${slot === 'me' ? '自分' : '相手'}のキャラを選ぶ">
      <div class="sheet-head"><h2>${slot === 'me' ? '自分のキャラ' : '相手のキャラ'}</h2><button type="button" class="x" data-act="closesheet" aria-label="閉じる">×</button></div>
      ${charGrid(slot)}
    </div>`;
  $sheet.hidden = false;
  document.body.classList.add('lock');
  $sheet.querySelector('.ch.on, .ch:not(.off)')?.focus();
}
function closeSheet() {
  $sheet.hidden = true;
  $sheet.innerHTML = '';
  if (!document.querySelector('.card-panel.open')) document.body.classList.remove('lock');
}

function setChar(slot, id) {
  st[slot] = id;
  save(KEY[slot], id);
  if (slot === 'vs' || !st.vs) st.side = slot;
  save(KEY.side, st.side);
  st.query = '';
}

// ---------- moves screen ----------

function viewChar(r) {
  if (r.move) return r.move.ch;
  if (st.side === 'me' && usable(st.me)) return st.me;
  if (usable(st.vs)) return st.vs;
  if (usable(st.me)) return st.me;
  return null;
}

function onboarding() {
  if (!st.vs) {
    return `<section class="hello">
      <p class="hello-k">はじめに</p>
      <h1>相手のキャラは？</h1>
      <p class="hello-sub">選んだキャラの技をタップすると、その技の数字と確反だけを出します。</p>
      ${charGrid('vs', { inline: true })}
    </section>`;
  }
  return `<section class="hello">
    <p class="hello-k">あと1つ</p>
    <h1>自分のキャラは？</h1>
    <p class="hello-sub">相手の技をガードしたとき、自分のどの技で反撃できるかを出すのに使います。</p>
    ${charGrid('me', { inline: true })}
    <button type="button" class="ghost" data-act="skipme">あとで選ぶ</button>
  </section>`;
}

function renderMoves(r) {
  const ch = viewChar(r);
  if (!ch && !r.move) { $view.innerHTML = onboarding(); return; }
  if (!r.move && st.vs && !st.me && !st.skipMe && !load('sf6v3.skippedMe', false)) { $view.innerHTML = onboarding(); return; }

  const stranger = r.move && r.move.ch !== st.me && r.move.ch !== st.vs;
  const sideSwitch = stranger
    ? `<div class="stranger"><b style="--c:${charColor(ch)}">${esc(charName(ch))}</b>の技を表示中 <button type="button" class="link" data-act="setchar" data-slot="vs" data-id="${ch}">相手に設定</button></div>`
    : '';
  $view.innerHTML = `<div class="moves">
    <section class="picker">
      ${sideSwitch}
      <div class="searchbox">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/></svg>
        <input id="q" type="search" enterkeyhint="search" autocomplete="off" placeholder="中足・236P・昇龍 など" aria-label="技を名前かコマンドで探す" value="${esc(st.query)}">
      </div>
      <div id="results" class="results" aria-live="polite"></div>
      <div id="sections">${sectionsHTML(ch, r.move)}</div>
    </section>
    <section class="card-panel${r.move ? ' open' : ''}" id="panel" aria-label="技の数字">${r.move ? cardHTML(r.move) : emptyCard()}</section>
  </div>`;
  document.body.classList.toggle('lock', !!r.move && matchMedia('(max-width: 899px)').matches);
  renderResults(ch);
  const panel = document.getElementById('panel');
  panel.scrollTop = 0;
  if (r.move && matchMedia('(min-width: 900px)').matches) {
    document.querySelector(`.picker [href="${moveHref(r.move)}"], .picker [data-group-of~="${CSS.escape(r.move.id)}"]`)?.scrollIntoView({ block: 'nearest' });
  }
}

function emptyCard() {
  return `<div class="empty-card">
    <p class="ec-k">技を選んでください</p>
    <p>左のボタンか検索から技を選ぶと、ここにその技の数字と確反が出ます。</p>
    <ul class="hints"><li><b>中足</b>・<b>大P</b>・<b>屈強K</b>のような呼び方</li><li><b>2MK</b>・<b>5HP</b>・<b>j強P</b></li><li><b>236P</b>・<b>623HP</b>のようなコマンド</li><li><b>昇龍</b>・<b>OD波動</b>のような技名の一部</li></ul>
  </div>`;
}

function renderResults(ch) {
  const box = document.getElementById('results');
  const secs = document.getElementById('sections');
  if (!box) return;
  const q = st.query.trim();
  if (!q) { box.innerHTML = ''; secs.hidden = false; return; }
  secs.hidden = true;
  const hits = D.search(st.index, ch, q, 30);
  box.innerHTML = hits.length
    ? `<p class="res-count">${hits.length}件</p><ul class="res-list">${hits.map((m) => `<li><a href="${moveHref(m)}" class="res"><span class="res-name">${esc(m.name)}</span><span class="res-sub">${esc(D.SECTION_LABEL[m._section])}${D.commandText(m) ? ' ・ ' + esc(D.commandText(m)) : ''}</span></a></li>`).join('')}</ul>`
    : `<p class="none">「${esc(q)}」に合う技がありません。名前の一部（例：昇龍）や、2MK・236P のような書き方も使えます。</p>`;
}

function dotFor(m) {
  const g = D.num(m.f.guard);
  return g == null ? '' : `<i class="dot t-${D.tone(g)}" aria-hidden="true"></i>`;
}

function sectionsHTML(ch, current) {
  const grid = D.normalGrid(st.index, ch);
  const cur = current ? D.groupForMove(st.index, current) : null;
  const curIds = new Set(cur ? cur.moves.map((m) => m.id) : []);
  const cell = (grp, label) => {
    if (!grp) return `<span class="cell empty" aria-hidden="true"></span>`;
    const m = grp.moves[0];
    const on = grp.moves.some((x) => curIds.has(x.id));
    return `<a class="cell${on ? ' on' : ''}" href="${moveHref(m)}" data-group-of="${grp.moves.map((x) => esc(x.id)).join(' ')}" aria-label="${esc(grp.key)}"><span class="btn b-${label.slice(1)}">${label}</span>${dotFor(m)}${grp.moves.length > 1 ? `<small>+${grp.moves.length - 1}</small>` : ''}</a>`;
  };
  const gridHTML = `<div class="ngrid" role="group" aria-label="通常技">
    ${D.STANCES.map((s) => `<span class="ns">${s}</span>${D.BUTTONS.map((b) => cell(grid[s][b], b)).join('')}`).join('')}
  </div>`;
  const chips = (section) => D.groupsIn(st.index, ch, section).map((grp) => {
    const on = grp.moves.some((x) => curIds.has(x.id));
    const vars = grp.moves.length > 1 ? grp.moves.map((x) => D.variantLabel(x._g)) : [];
    const sub = vars.length ? (vars.length <= 4 && vars.join('').length <= 10 ? vars.join('・') : `${vars.length}種`) : '';
    return `<a class="chip${on ? ' on' : ''}" href="${moveHref(grp.moves[0])}" data-group-of="${grp.moves.map((x) => esc(x.id)).join(' ')}">${esc(grp.key)}${sub ? `<small>${esc(sub)}</small>` : ''}</a>`;
  }).join('');
  const extraNormals = chips('normal');
  const block = (title, body, open = true) => body ? `<section class="blk"><h2>${title}</h2>${body}</section>` : '';
  return `${block('通常技', gridHTML + (extraNormals ? `<div class="chips">${extraNormals}</div>` : '') + `<p class="legend"><i class="dot t-plus"></i>ガードで有利 <i class="dot t-even"></i>五分 <i class="dot t-minus"></i>少し不利 <i class="dot t-punish"></i>−4以下</p>`)}
    ${block('必殺技', `<div class="chips">${chips('special')}</div>`)}
    ${block('特殊技', `<div class="chips">${chips('unique')}</div>`)}
    ${block('SA', `<div class="chips">${chips('super')}</div>`)}
    ${block('投げ', `<div class="chips">${chips('throw')}</div>`)}
    <details class="blk sys"${cur && cur.section === 'system' ? ' open' : ''}><summary><h2>共通システム</h2></summary><div class="chips">${chips('system')}</div></details>`;
}

// ---------- move card ----------

function perspective(m) {
  // "mine": the player is the one doing this move. Otherwise the player is defending against it.
  let mine;
  if (m.ch === st.me && m.ch === st.vs) mine = st.side === 'me';
  else mine = m.ch === st.me;
  const other = mine ? (usable(st.vs) ? st.vs : null) : (usable(st.me) ? st.me : null);
  return { mine, other, stranger: m.ch !== st.me && m.ch !== st.vs };
}

function statHTML(m, key) {
  const f = D.FIELDS.find((x) => x.key === key);
  const v = D.fieldValue(m, key);
  const unit = FRAME_FIELDS.has(key) && v.n != null ? '<small>F</small>' : (key === 'total' && v.text !== '—' ? '<small>F</small>' : '');
  const label = key === 'guard' ? 'ガード時' : key === 'hit' ? 'ヒット時' : f.label;
  const long = v.text.length > 6;
  return `<div class="stat t-${v.tone || 'x'}${long ? ' long' : ''}"><span class="stat-k">${esc(label)}</span><span class="stat-v">${esc(minus(v.text))}${unit}</span></div>`;
}

function punishList(res, ownerCh, cls) {
  const key = cls + res.window;
  const showAll = st.showAll[key];
  const list = showAll ? D.punishers(st.index, ownerCh, -res.window, { limit: 0 }).list : res.list;
  return `<ol class="plist">${list.map((p) => `<li><a href="${moveHref(p.move)}"><span class="p-name">${esc(p.move.name)}</span>${p.meter ? `<span class="meter m-${p.meter}">${p.meter}</span>` : p.move._section === 'throw' ? '<span class="meter">投げ</span>' : ''}<span class="p-num"><b>${p.startup}</b>F</span><span class="p-dmg">${p.damage.toLocaleString()}</span></a></li>`).join('')}</ol>
    ${res.all > res.list.length && !showAll ? `<button type="button" class="more" data-act="showall" data-key="${key}">間に合う技をすべて見る（${res.all}）</button>` : ''}`;
}

function verdictHTML(m) {
  const { mine, other } = perspective(m);
  const g = m.f.guard;
  const out = [];
  const meName = charName(st.me), vsName = charName(st.vs);
  if (g && g.k === 'num' && !g.a) {
    const n = g.v[0];
    if (!other) {
      out.push(`<div class="say plain"><p class="say-h">${n < 0 ? `ガードされると${-n}F不利` : n > 0 ? `ガードさせて${n}F有利` : 'ガードで五分'}</p>
        <p class="say-s">${mine ? '相手' : '自分'}のキャラを選ぶと、確反があるかどうかをここに出します。</p>
        <button type="button" class="link" data-act="pick" data-slot="${mine ? 'vs' : 'me'}">${mine ? '相手' : '自分'}のキャラを選ぶ</button></div>`);
    } else if (!mine) {
      if (n < 0) {
        const res = D.punishers(st.index, other, n, { limit: 4 });
        if (res.list.length) {
          out.push(`<div class="say good"><p class="say-h">ガードしたら確反あり</p>
            <p class="say-s">${esc(meName)}が${-n}F有利。発生${-n}F以内の技が間に合います（単発ダメージ順。距離は考えていません）。</p>${punishList(res, other, 'p')}</div>`);
        } else {
          out.push(`<div class="say plain"><p class="say-h">ガードしたら${-n}F有利、確反なし</p><p class="say-s">${esc(meName)}の一番速い技は発生${res.fastest ? res.fastest.startup : '?'}Fなので間に合いません。</p></div>`);
        }
      } else if (n === 0) {
        out.push(`<div class="say plain"><p class="say-h">ガードしたら五分</p></div>`);
      } else {
        out.push(`<div class="say warn"><p class="say-h">ガードしても相手が${n}F有利</p><p class="say-s">ガードした後は${esc(vsName)}が先に動けます。</p></div>`);
      }
    } else {
      if (n < 0) {
        const res = D.punishers(st.index, other, n, { limit: 3 });
        if (res.list.length) {
          out.push(`<div class="say bad"><p class="say-h">ガードされたら確反</p>
            <p class="say-s">${-n}F不利。${esc(vsName)}の発生${-n}F以内の技で反撃されます。</p>${punishList(res, other, 'q')}</div>`);
        } else {
          out.push(`<div class="say plain"><p class="say-h">ガードされると${-n}F不利、確反なし</p><p class="say-s">${esc(vsName)}の一番速い技は発生${res.fastest ? res.fastest.startup : '?'}Fです。</p></div>`);
        }
      } else if (n === 0) {
        out.push(`<div class="say plain"><p class="say-h">ガードされて五分</p></div>`);
      } else {
        out.push(`<div class="say good"><p class="say-h">ガードさせて${n}F有利</p><p class="say-s">ガードさせた後、${esc(meName)}が先に動けます。</p></div>`);
      }
    }
  } else if (g && (g.k === 'range' || g.k === 'multi' || (g.k === 'num' && g.a))) {
    out.push(`<div class="say plain"><p class="say-h">ガード時の有利は状況で変わります</p><p class="say-s">公式の表記は「${esc(m.raw.guard_advantage)}」です。条件は下の備考を見てください。確反の判定はしていません。</p></div>`);
  }
  const h = m.f.hit;
  if (h && h.k === 'kd') {
    out.push(`<p class="say-line">ヒットでダウンを奪います（ダウン後の有利フレームは公式データにありません）。</p>`);
  } else if (mine && h && h.k === 'num' && !h.a && h.v[0] >= 1) {
    const links = D.linksAfter(st.index, m.ch, h.v[0]);
    if (links.length) {
      out.push(`<div class="say plain"><p class="say-h">ヒットで+${h.v[0]}F、つながる通常技</p><p class="say-s">発生${h.v[0]}F以内の通常技が目押しでつながります（フレーム上の計算）。</p>
        <ol class="plist">${links.map((p) => `<li><a href="${moveHref(p.move)}"><span class="p-name">${esc(p.move.name)}</span><span class="p-num"><b>${p.startup}</b>F</span><span class="p-dmg">${p.damage.toLocaleString()}</span></a></li>`).join('')}</ol></div>`);
    }
  }
  return out.join('');
}

function cardHTML(m) {
  const grp = D.groupForMove(st.index, m);
  const pinned = st.pins.includes(m.id);
  const cmd = D.commandText(m);
  const vars = grp && grp.moves.length > 1
    ? `<div class="vars" role="tablist" aria-label="種類">${grp.moves.map((x) => `<a role="tab" aria-selected="${x.id === m.id}" class="var${x.id === m.id ? ' on' : ''}" href="${moveHref(x)}">${esc(D.variantLabel(x._g))}</a>`).join('')}</div>`
    : '';
  const attr = (m.raw.attribute || '').trim();
  const inv = (m.inv || []).map((x) => `<span class="tag inv">${esc(x.text)}</span>`).join('');
  const notes = (m.notes || []).filter(Boolean);
  const tips = Object.entries(m.tips || {});
  const g = m._g;
  const title = g.stance ? `${g.key}<small>${esc(g.nick)}</small>` : esc(g.key);
  return `<article class="card" style="--c:${charColor(m.ch)}">
    <div class="card-top">
      <button type="button" class="back" data-act="close" aria-label="閉じる"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg><span>戻る</span></button>
      <span class="who-chip">${esc(charName(m.ch))}<span>${esc(D.SECTION_LABEL[m._section])}</span></span>
      <button type="button" class="pin${pinned ? ' on' : ''}" data-act="pin" data-id="${esc(m.id)}" aria-pressed="${pinned}">${pinned ? '★ ピン済み' : '☆ ピン'}</button>
    </div>
    <h2 class="card-title">${title}</h2>
    ${cmd ? `<p class="cmd">${esc(cmd)}</p>` : '<p class="cmd none">コマンド表記なし（公式ページで取得できず）</p>'}
    ${vars}
    <div class="stats n${Math.min(st.fields.length, 4)}">${st.fields.map((k) => statHTML(m, k)).join('')}</div>
    ${attr || inv ? `<div class="tags">${attr ? `<span class="tag">属性 ${esc(attr)}</span>` : ''}${inv}</div>` : ''}
    <div class="says">${verdictHTML(m)}</div>
    <details class="all">
      <summary>すべての数値・備考</summary>
      <dl class="kv">${D.FIELDS.map((f) => { const v = D.fieldValue(m, f.key); return `<div><dt>${esc(f.label)}</dt><dd>${esc(v.text)}${v.note ? `<small>${esc(v.note)}</small>` : ''}</dd></div>`; }).join('')}</dl>
      ${notes.length ? `<h3>備考</h3><ul class="notes">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
      ${tips.length ? `<h3>公式の補足</h3><ul class="notes">${tips.map(([k, v]) => `<li><b>${esc(k)}</b> ${esc(v)}</li>`).join('')}</ul>` : ''}
      <p class="src">出典：<a href="${esc(m.url)}" target="_blank" rel="noopener">CAPCOM公式 ${esc(charName(m.ch))} フレームデータ</a>（クラシック、${esc(st.index.data.snapshot)}取得）</p>
    </details>
  </article>`;
}

function punishGroups(list) {
  const order = ['normal', 'unique', 'special', 'super'];
  const label = { normal: '通常技', unique: '特殊技', special: '必殺技', super: 'SA' };
  return order.map((sec) => {
    const items = list.filter((x) => x.move._section === sec).sort((a, b) => b.guard - a.guard || a.move.row - b.move.row);
    if (!items.length) return '';
    const key = 'vs-p-' + sec;
    const hide = sec === 'super' && !st.showAll[key];
    const body = `<ul class="rows">${items.map((x) => `<li><a href="${moveHref(x.move)}"><span class="r-n">${esc(x.move.name)}</span><span class="r-v t-punish">${minus(x.guard)}</span><span class="r-x">${x.best ? `→ ${esc(x.best.move.name)}（発生${x.best.startup}F・${x.best.damage.toLocaleString()}）` : ''}</span></a></li>`).join('')}</ul>`;
    return `<h3 class="rows-h">${label[sec]} <span>${items.length}</span></h3>${hide ? `<button type="button" class="more" data-act="showall" data-key="${key}">SAを見る（${items.length}）</button>` : body}`;
  }).join('');
}

// ---------- matchup screen ----------

function renderVs() {
  if (!usable(st.vs)) {
    $view.innerHTML = `<section class="hello"><h1>相手のキャラは？</h1><p class="hello-sub">相手の技のうち、確反がある技・ガードしても相手有利な技・速い技だけをまとめます。</p>${charGrid('vs', { inline: true })}</section>`;
    return;
  }
  const mu = D.matchup(st.index, st.vs, usable(st.me) ? st.me : null);
  const vsName = charName(st.vs), meName = charName(st.me);
  const rows = (list, kind, key, n = 8) => {
    const all = st.showAll[key];
    const shown = all ? list : list.slice(0, n);
    return `<ul class="rows">${shown.map((x) => {
      const right = kind === 'p'
        ? `<span class="r-v t-punish">${minus(x.guard)}</span><span class="r-x">${x.best ? `→ ${esc(x.best.move.name)}` : ''}</span>`
        : kind === 's' ? `<span class="r-v t-plus">+${x.guard}</span><span class="r-x"></span>` : `<span class="r-v">${x.startup}F</span><span class="r-x"></span>`;
      return `<li><a href="${moveHref(x.move)}"><span class="r-n">${esc(x.move.name)}</span>${right}</a></li>`;
    }).join('')}</ul>${list.length > n && !all ? `<button type="button" class="more" data-act="showall" data-key="${key}">残り${list.length - n}件を見る</button>` : ''}`;
  };
  $view.innerHTML = `<div class="vs">
    <h1 class="who" style="--c:${charColor(st.vs)}">${esc(vsName)}対策</h1>
    <p class="vs-sub">${usable(st.me) ? `${esc(meName)}で戦うときに覚えておく技だけ。タップで詳しい数字が出ます。` : '自分のキャラを選ぶと、確反がある技も出せます。'}</p>
    ${usable(st.me) ? `<section class="vs-blk">
      <h2><span class="ico t-good">◎</span>確反がある技 <b>${mu.punishable.length}</b></h2>
      <p class="vs-note">ガードしたら${esc(meName)}で反撃できる技（ガード硬直差−${mu.myFast}以下。${esc(meName)}の一番速い技が発生${mu.myFast}F）。反撃がぎりぎりの技を上に並べています。右下は間に合う技で単発ダメージが一番大きいもの。</p>
      ${mu.punishable.length ? punishGroups(mu.punishable) : '<p class="none">ありません。</p>'}
    </section>` : `<section class="vs-blk"><button type="button" class="primary" data-act="pick" data-slot="me">自分のキャラを選ぶ</button></section>`}
    <section class="vs-blk">
      <h2><span class="ico t-warn">！</span>ガードしても相手有利 <b>${mu.safePlus.length}</b></h2>
      <p class="vs-note">ガードした後も${esc(vsName)}が先に動けます。割り込もうとしないほうがいい技。</p>
      ${mu.safePlus.length ? rows(mu.safePlus, 's', 'vs-s') : '<p class="none">ありません。</p>'}
    </section>
    <section class="vs-blk">
      <h2><span class="ico">⚡</span>${esc(vsName)}の速い技</h2>
      <p class="vs-note">固めの隙間に割り込んでくる技の目安。</p>
      ${rows(mu.quick, 'q', 'vs-q', 6)}
    </section>
    <p class="fine">計算はフレームだけです。距離・ノックバック・判定の形・ゲージ量は公式データにないので考えていません。地上で普通に出せる技だけを対象にし、条件付き（※）の値は除いています。</p>
  </div>`;
}

// ---------- pins ----------

function renderPins() {
  const moves = st.pins.map((id) => st.index.byId.get(id)).filter(Boolean);
  if (!moves.length) {
    $view.innerHTML = `<section class="hello"><h1>ピンはまだありません</h1><p class="hello-sub">技の画面で「☆ ピン」を押すと、ここに並びます。よく確認する技や、キャラをまたいで比べたい技を置いておけます。</p><a class="primary" href="#/">技を選ぶ</a></section>`;
    return;
  }
  $view.innerHTML = `<div class="pins">
    <div class="pins-head"><h1>ピン <b>${moves.length}</b></h1><button type="button" class="ghost" data-act="clearpins">すべて外す</button></div>
    <ul class="minis">${moves.map((m) => `<li class="mini" style="--c:${charColor(m.ch)}">
      <a href="${moveHref(m)}"><span class="mini-ch">${esc(charName(m.ch))}</span><span class="mini-n">${esc(m.name)}</span>
      <span class="mini-stats">${st.fields.map((k) => { const v = D.fieldValue(m, k); const f = D.FIELDS.find((x) => x.key === k); return `<span class="ms t-${v.tone || 'x'}"><small>${esc(k === 'guard' ? 'ガード' : k === 'hit' ? 'ヒット' : f.label)}</small>${esc(minus(v.text))}</span>`; }).join('')}</span></a>
      <button type="button" class="x" data-act="unpin" data-id="${esc(m.id)}" aria-label="${esc(m.name)}のピンを外す">×</button></li>`).join('')}</ul>
  </div>`;
}

// ---------- settings ----------

function renderSettings() {
  const theme = document.documentElement.dataset.theme || 'auto';
  const d = st.index.data;
  const ok = st.index.chars.filter((c) => c.available).length;
  $view.innerHTML = `<div class="settings">
    <section class="set-blk">
      <h1>技の画面で大きく出す数字</h1>
      <p class="vs-note">見たい数字だけ選んでください（1〜6個、選んだ順に並びます）。ピンの画面も同じ数字になります。</p>
      <div class="toggles">${D.FIELDS.map((f) => { const i = st.fields.indexOf(f.key); return `<button type="button" class="tog${i >= 0 ? ' on' : ''}" data-act="field" data-key="${f.key}" aria-pressed="${i >= 0}">${i >= 0 ? `<b>${i + 1}</b>` : ''}${esc(f.label)}</button>`; }).join('')}</div>
      <button type="button" class="link" data-act="resetfields">最初の3つ（発生・ガード・ヒット）に戻す</button>
    </section>
    <section class="set-blk">
      <h2>画面の色</h2>
      <div class="segs small">${[['auto', '自動'], ['dark', 'ダーク'], ['light', 'ライト']].map(([k, l]) => `<button type="button" class="seg${theme === k ? ' on' : ''}" data-act="theme" data-theme="${k}">${l}</button>`).join('')}</div>
    </section>
    <section class="set-blk about">
      <h2>データについて</h2>
      <ul>
        <li>CAPCOM公式「STREET FIGHTER 6」キャラクターページのフレームデータ（クラシック操作）を${esc(d.snapshot)}に取得したものです。${ok}キャラ・${d.moves.length.toLocaleString()}技。</li>
        <li>ティファは公式のフレームデータが未公開のため、まだ載っていません。</li>
        <li>イングリッド・ヤスミンの一部の技は、持続の内訳が公式ページで取れていません。アレックス・イングリッド・ヤスミン・アルジュンはコマンドの表記がありません。</li>
        <li>ガード硬直・ヒット硬直の長さ、ダウン後の有利フレーム、コンボのダメージは公式データにないので出していません。</li>
        <li>確反は「ガード硬直差」と「発生」だけで計算しています。距離やノックバックで届かない場合があります。</li>
        <li>データの権利は株式会社カプコンにあります。これは非公式のツールです。</li>
      </ul>
    </section>
  </div>`;
}

// ---------- main render ----------

function render() {
  const r = route();
  renderTabs(r.name);
  renderBar(r);
  document.body.dataset.route = r.name;
  if (r.name !== 'moves') document.body.classList.remove('lock');
  if (r.name === 'moves') renderMoves(r);
  else if (r.name === 'vs') renderVs();
  else if (r.name === 'pins') renderPins();
  else renderSettings();
  if (r.name !== 'moves' || !r.move) window.scrollTo(0, 0);
}

function rerenderKeepScroll() {
  const y = window.scrollY;
  const panel = document.getElementById('panel');
  const py = panel ? panel.scrollTop : 0;
  render();
  window.scrollTo(0, y);
  const p2 = document.getElementById('panel');
  if (p2) p2.scrollTop = py;
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  if (act === 'pick') { openPicker(el.dataset.slot); return; }
  if (act === 'closesheet') { closeSheet(); return; }
  if (act === 'setchar') {
    setChar(el.dataset.slot, el.dataset.id);
    closeSheet();
    if (route().move) location.hash = '#/'; else render();
    return;
  }
  if (act === 'skipme') { st.skipMe = true; save('sf6v3.skippedMe', true); render(); return; }
  if (act === 'swap') {
    [st.me, st.vs] = [st.vs, st.me];
    save(KEY.me, st.me); save(KEY.vs, st.vs);
    rerenderKeepScroll();
    return;
  }
  if (act === 'side') {
    const side = el.dataset.side;
    if (el.getAttribute('aria-pressed') === 'true' && !route().move) { openPicker(side); return; }
    st.side = side; save(KEY.side, st.side); st.query = '';
    if (route().move) location.hash = '#/'; else render();
    return;
  }
  if (act === 'close') {
    if (history.length > 1 && sessionStorage.getItem('sf6v3.inapp')) history.back(); else location.hash = '#/';
    return;
  }
  if (act === 'pin' || act === 'unpin') {
    const id = el.dataset.id;
    st.pins = st.pins.includes(id) ? st.pins.filter((x) => x !== id) : [...st.pins, id];
    save(KEY.pins, st.pins);
    rerenderKeepScroll();
    return;
  }
  if (act === 'clearpins') { st.pins = []; save(KEY.pins, st.pins); render(); return; }
  if (act === 'showall') { st.showAll[el.dataset.key] = true; rerenderKeepScroll(); return; }
  if (act === 'field') {
    const k = el.dataset.key;
    if (st.fields.includes(k)) { if (st.fields.length > 1) st.fields = st.fields.filter((x) => x !== k); }
    else if (st.fields.length < 6) st.fields = [...st.fields, k];
    save(KEY.fields, st.fields);
    rerenderKeepScroll();
    return;
  }
  if (act === 'resetfields') { st.fields = [...D.DEFAULT_FIELDS]; save(KEY.fields, st.fields); rerenderKeepScroll(); return; }
  if (act === 'theme') {
    const t = el.dataset.theme;
    if (t === 'auto') { delete document.documentElement.dataset.theme; try { localStorage.removeItem(KEY.theme); } catch { /* */ } }
    else { document.documentElement.dataset.theme = t; try { localStorage.setItem(KEY.theme, t); } catch { /* */ } }
    rerenderKeepScroll();
  }
});

document.addEventListener('input', (e) => {
  if (e.target.id !== 'q') return;
  st.query = e.target.value;
  const r = route();
  renderResults(viewChar(r));
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'q') {
    const first = document.querySelector('.res-list a');
    if (first) { e.preventDefault(); e.target.blur(); location.hash = first.getAttribute('href'); }
  }
  if (e.key === 'Escape') {
    if (!$sheet.hidden) closeSheet();
    else if (route().move) location.hash = '#/';
  }
});

window.addEventListener('hashchange', () => {
  sessionStorage.setItem('sf6v3.inapp', '1');
  closeSheet();
  render();
});
matchMedia('(max-width: 899px)').addEventListener('change', () => render());

async function start() {
  try {
    const res = await fetch('data/sf6.json?v=20261219b');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    clearTimeout(window.SF6_BOOT);
    st.index = D.buildIndex(data);
    for (const k of ['me', 'vs']) if (st[k] && !usable(st[k])) st[k] = null;
    st.pins = st.pins.filter((id) => st.index.byId.has(id));
    st.fields = st.fields.filter((k) => D.FIELDS.some((f) => f.key === k));
    if (!st.fields.length) st.fields = [...D.DEFAULT_FIELDS];
    sessionStorage.removeItem('sf6v3.inapp');
    render();
  } catch (err) {
    $view.innerHTML = `<p class="none">データを読み込めませんでした（${esc(err.message)}）。ページを読み込み直してください。</p>`;
  }
}
start();
