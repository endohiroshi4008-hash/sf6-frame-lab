// Shared DOM helpers and renderers. All data text is inserted as text nodes (never innerHTML).
import { FIELD, KIND_LABELS } from '../fields.js';

export function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else if (k in e && k !== 'list' && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return e;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

export const App = {
  data: null,
  chars: [],
  charById: {},
  charOrder: {},
  moves: [],
  byId: {},
  byChar: {},
};

export function initData(data) {
  App.data = data;
  App.chars = data.characters;
  App.moves = data.moves;
  data.characters.forEach((c, i) => { App.charById[c.id] = c; App.charOrder[c.id] = i; });
  for (const m of data.moves) {
    App.byId[m.id] = m;
    (App.byChar[m.ch] ||= []).push(m);
  }
}

export function charName(id) {
  return App.charById[id]?.name ?? id;
}

export function acquiredChars() {
  return App.chars.filter((c) => c.status === 'acquired');
}

export function signClass(n) {
  return n > 0 ? 'pos' : n < 0 ? 'neg' : 'zero';
}

// Official cell text with meaning classes. raw is the unchanged official string.
function officialNumCell(val, raw, signed) {
  const span = el('span', { class: 'v' });
  if (val.k === 'blank') { span.classList.add('blank'); return span; }
  if (val.k === 'kd') { span.classList.add('kd'); span.title = 'ダウン（D）'; span.textContent = raw; return span; }
  if (val.k === 'dash') { span.classList.add('dash'); span.title = KIND_LABELS.dash; span.textContent = raw; return span; }
  if (val.k === 'num' && signed) span.classList.add(signClass(val.v[0]));
  if (val.k === 'range' || val.k === 'multi') span.classList.add('multi');
  if (val.k === 'text') span.classList.add('text');
  if (val.a) span.classList.add('ann');
  span.textContent = raw;
  return span;
}

export function renderCommand(m) {
  const wrap = el('span', { class: 'cmd' });
  if (!m.cmd.tok.length) {
    wrap.textContent = m.cmd.text;
    return wrap;
  }
  for (const [t, v] of m.cmd.tok) {
    if (t === 'b') {
      const cls = v.startsWith('弱') ? 'l' : v.startsWith('中') ? 'm' : v.startsWith('強') ? 'h' : 'x';
      wrap.append(el('span', { class: `btn b-${cls} ${v.endsWith('P') ? 'p' : 'k'}` }, v));
    } else if (t === 'd') wrap.append(el('span', { class: 'dir' }, v));
    else wrap.append(el('span', { class: 'ctext' }, v));
  }
  return wrap;
}

const SIGNED = new Set(['hit', 'guard']);

export function renderCell(key, m) {
  const f = FIELD[key];
  switch (key) {
    case 'ch': return el('span', { class: 'chname' }, charName(m.ch));
    case 'cmd': return renderCommand(m);
    case 'name': return el('span', { class: 'mvname' }, m.name);
    case 'total': {
      if (!m.total) return el('span', { class: 'v blank' });
      const s = el('span', { class: 'v' + (m.total.a ? ' ann' : '') }, (m.total.a ? '※' : '') + m.total.v);
      s.append(el('sup', { class: m.total.src === 'official' ? 'src-o' : 'src-c', title: m.total.src === 'official' ? '公式の「全体」表記' : '計算値：' + m.total.formula },
        m.total.src === 'official' ? '公' : '計'));
      return s;
    }
  }
  if (f.raw) {
    if (f.type === 'num') return officialNumCell(f.get(m), m.raw[f.raw], SIGNED.has(key));
    const raw = m.raw[f.raw];
    return el('span', { class: 'v t' + (raw === '' ? ' blank' : ''), title: raw.length > 20 ? raw : null }, raw.replace(/\n/g, ' / '));
  }
  const v = f.get(m);
  if (f.type === 'set') return el('span', { class: 'v' }, v.join('・'));
  if (f.type === 'text') return el('span', { class: 'v t' }, String(v));
  // derived / computed numbers
  if (v.k === 'unverified') return el('span', { class: 'v unver', title: '持続の詳細ポップアップが未取得のため不明' }, '未取得');
  if (v.k === 'num') return el('span', { class: 'v derived' + (v.a ? ' ann' : '') }, (v.a ? '※' : '') + v.v[0]);
  if (v.k === 'multi' || v.k === 'range') return el('span', { class: 'v derived multi' }, v.v.join(v.k === 'range' ? '～' : ', '));
  return el('span', { class: 'v blank' });
}

export function fieldLabel(key, short = false) {
  const f = FIELD[key];
  return short ? f.short : f.label;
}

export const SRC_LABEL = { official: '公式', derived: '公式表記から抽出', computed: '計算値', mixed: '公式または計算値' };

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// Compare selection kept for the browser session (not a favorites feature).
const SEL_KEY = 'sf6lab.compare';
export const Selection = {
  get() {
    try { return JSON.parse(sessionStorage.getItem(SEL_KEY) || '[]'); } catch { return []; }
  },
  set(ids) { sessionStorage.setItem(SEL_KEY, JSON.stringify([...new Set(ids)])); document.dispatchEvent(new Event('selchange')); },
  toggle(id) { const s = new Set(this.get()); s.has(id) ? s.delete(id) : s.add(id); this.set([...s]); },
  has(id) { return this.get().includes(id); },
  clear() { this.set([]); },
};

// A character + move picker. onChange(moveId|null)
export function movePicker({ charId, moveId, onChange, label = '', allowEmpty = true, filter = null }) {
  const chSel = el('select', { 'aria-label': (label || '') + 'キャラクター' });
  for (const c of acquiredChars()) chSel.append(el('option', { value: c.id, selected: c.id === charId }, c.name));
  const mvSel = el('select', { 'aria-label': (label || '') + '技', class: 'mvsel' });
  function fill() {
    clear(mvSel);
    if (allowEmpty) mvSel.append(el('option', { value: '' }, '（技を選択）'));
    let cat = null, og = null;
    for (const m of App.byChar[chSel.value] || []) {
      if (filter && !filter(m)) continue;
      if (m.cat !== cat) { cat = m.cat; og = el('optgroup', { label: cat }); mvSel.append(og); }
      og.append(el('option', { value: m.id, selected: m.id === moveId }, m.name));
    }
  }
  fill();
  chSel.addEventListener('change', () => { fill(); onChange(mvSel.value || null, chSel.value); });
  mvSel.addEventListener('change', () => onChange(mvSel.value || null, chSel.value));
  return el('span', { class: 'picker' }, label ? el('span', { class: 'plabel' }, label) : null, chSel, mvSel);
}

export function officialLink(m) {
  return el('a', { href: m.url, target: '_blank', rel: 'noopener noreferrer', class: 'srclink' }, '公式フレーム表');
}
