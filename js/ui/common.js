// Shared DOM helpers, data access and value formatting.
// All data text is inserted as text nodes (never innerHTML). No cell ever shows null / undefined / [object Object].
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

export const App = { data: null, chars: [], charById: {}, charOrder: {}, moves: [], byId: {}, byChar: {} };

export function initData(data) {
  App.data = data;
  App.chars = data.characters;
  App.moves = data.moves;
  App.charById = {}; App.charOrder = {}; App.byId = {}; App.byChar = {};
  data.characters.forEach((c, i) => { App.charById[c.id] = c; App.charOrder[c.id] = i; });
  for (const m of data.moves) {
    App.byId[m.id] = m;
    (App.byChar[m.ch] ||= []).push(m);
  }
}

export const charName = (id) => App.charById[id]?.name ?? String(id ?? '');
export const acquiredChars = () => App.chars.filter((c) => c.status === 'acquired');
export const isPhone = () => (window.innerWidth || 1280) <= 760;

export const signClass = (n) => (n > 0 ? 'pos' : n < 0 ? 'neg' : 'zero');
export const fmtSignedNum = (n) => (n > 0 ? `+${n}` : String(n));

// Short header labels. The long label is FIELD[key].label (shown as the header's tooltip and in menus).
export const HEAD = {
  ch: 'キャラ', name: '技名', cat: '分類', cmd: 'コマンド', tag: '区分', startup: '発生', active: '持続', act_first: '持続開始',
  act_last: '持続終了', act_dur: '持続F数', act_count: '持続区間数', recovery: '硬直', landing: '着地硬直', total: '全体',
  hit: 'ヒット', guard: 'ガード', cancel: 'キャンセル', damage: 'ダメージ', combo_scaling: 'コンボ補正', sc_starter: '始動補正',
  sc_combo: 'コンボ補正%', sc_instant: '即時補正', sc_multiply: '乗算補正', dgh: 'D増加', dlg: 'D減少(G)', dlp: 'D減少(PC)',
  sa: 'SA増加', attr: '属性', inv_type: '無敵', inv_first: '無敵開始', inv_last: '無敵終了', notes: '備考', any: '全文',
};
export const headLabel = (k) => HEAD[k] || FIELD[k]?.short || k;

// Meaning of every non-numeric state. Used for tooltips, screen-reader labels and the data page legend.
export const STATE = {
  blank: { sym: '·', name: '空欄', text: '公式表のこの欄は空欄です（0ではありません）' },
  dash: { sym: 'ー', name: 'ー', text: '公式表の表記そのままです（数値はありません）' },
  kd: { sym: 'D', name: 'ダウン', text: 'D＝ダウン。ヒットすると相手がダウンするため、硬直差の数値はありません' },
  none: { sym: '—', name: '該当なし', text: 'この技にはこの項目がありません' },
  unver: { sym: '未取得', name: '未取得', text: '公式の持続の内訳を取得できていないため不明です' },
  ann: { sym: '※', name: '※付き', text: '※付きの値は条件付きです（条件は備考・技の詳細を参照）' },
  multi: { sym: '～', name: '範囲・複数値', text: '範囲や複数の値は公式表記のまま表示しています' },
  text: { sym: '表記', name: '文字表記', text: '数値ではない公式表記です（技の詳細で原文を確認できます）' },
};

function stateSpan(kind, shown) {
  const s = STATE[kind];
  return el('span', { class: 'v ' + kind, title: s.text, 'aria-label': kind === 'kd' ? 'ダウン' : s.name }, shown ?? s.sym);
}

const SIGNED = new Set(['hit', 'guard']);
const oneLine = (s) => String(s ?? '').replace(/\s*\n\s*/g, ' / ');

// Official numeric cell. The official string stays in m.raw; the display only adds a + to positive advantages.
function officialNum(key, val, raw) {
  switch (val.k) {
    case 'blank': return stateSpan('blank');
    case 'none': return stateSpan('none');
    case 'kd': return stateSpan('kd', raw || 'D');
    case 'dash': return stateSpan('dash', raw || 'ー');
    case 'unverified': return stateSpan('unver');
    default: break;
  }
  if (val.k === 'num') {
    const n = val.v[0];
    const plain = /^※?\s*[-+]?\d+$/.test(raw.trim());
    if (plain) {
      const txt = (val.a ? '※' : '') + (SIGNED.has(key) ? fmtSignedNum(n) : String(n));
      const cls = 'v' + (SIGNED.has(key) ? ' ' + signClass(n) : '') + (val.a ? ' ann' : '');
      return el('span', { class: cls, title: val.a ? `${STATE.ann.text}（公式表記「${raw}」）` : null }, txt);
    }
  }
  const multi = val.k === 'range' || val.k === 'multi';
  const cls = 'v' + (multi ? ' multi' : val.k === 'text' ? ' t' : '') + (val.a ? ' ann' : '');
  const title = [multi ? STATE.multi.text : val.k === 'text' ? STATE.text.text : '', val.a ? STATE.ann.text : ''].filter(Boolean).join('。');
  return el('span', { class: cls, title: title || null }, oneLine(raw));
}

export function commandText(m) {
  return m.cmd.tok.length ? m.cmd.tok.map((t) => t[1]).join(' ') : (m.cmd.text || '');
}

export function renderCommand(m) {
  const wrap = el('span', { class: 'cmd', 'aria-label': 'コマンド ' + commandText(m) });
  if (!m.cmd.tok.length) {
    if (m.cmd.text) wrap.textContent = m.cmd.text;
    else wrap.append(stateSpan('none'));
    return wrap;
  }
  for (const [t, v] of m.cmd.tok) {
    if (t === 'b') {
      const c = v.startsWith('弱') ? 'l' : v.startsWith('中') ? 'm' : v.startsWith('強') ? 'h' : 'x';
      wrap.append(el('span', { class: 'bt b-' + c, 'aria-hidden': 'true' }, v));
    } else if (t === 'd') wrap.append(el('span', { class: 'dir', 'aria-hidden': 'true' }, v));
    else wrap.append(el('span', { class: 'ctext', 'aria-hidden': 'true' }, v));
  }
  return wrap;
}

export function totalCell(m) {
  if (!m.total) return stateSpan('none');
  const isO = m.total.src === 'official';
  return el('span', { class: 'v' + (m.total.a ? ' ann' : ''), title: isO ? '公式の「全体」表記の値' : '計算値：' + (m.total.formula || '') },
    (m.total.a ? '※' : '') + m.total.v, el('span', { class: 'srcmark', 'aria-label': isO ? '（公式）' : '（計算値）' }, isO ? '公' : '計'));
}

export function renderCell(key, m) {
  if (key === 'ch') return el('span', {}, charName(m.ch));
  if (key === 'name') return el('span', {}, m.name);
  if (key === 'cmd') return renderCommand(m);
  if (key === 'cat') return el('span', { class: 'v t' }, m.cat);
  if (key === 'total') return totalCell(m);
  const f = FIELD[key];
  if (!f) return stateSpan('none');
  if (f.raw) {
    const raw = m.raw[f.raw] ?? '';
    if (f.type === 'num') return officialNum(key, f.get(m), raw);
    if (raw === '') return stateSpan('blank');
    if (key === 'notes' || key === 'combo_scaling') return el('span', { class: 'clamp', title: raw }, oneLine(raw));
    return el('span', { class: 'v t' }, oneLine(raw));
  }
  const v = f.get(m);
  if (f.type === 'set') return v.length ? el('span', { class: 'v t' }, v.join('・')) : stateSpan('none');
  if (f.type === 'text') return v ? el('span', { class: 'clamp' }, oneLine(v)) : stateSpan('blank');
  switch (v.k) {
    case 'num': return el('span', { class: 'v' + (v.a ? ' ann' : '') }, (v.a ? '※' : '') + v.v[0]);
    case 'multi': case 'range': return el('span', { class: 'v multi', title: STATE.multi.text }, v.v.join(v.k === 'range' ? '～' : ', '));
    case 'unverified': return stateSpan('unver');
    case 'text': return stateSpan('text');
    case 'none': return stateSpan('none');
    default: return stateSpan('blank');
  }
}

export const cellText = (key, m) => renderCell(key, m).textContent;

export const SRC_LABEL = { official: '公式表記', derived: '公式表記から抽出', computed: '計算値', mixed: '公式表記または計算値' };
export { KIND_LABELS };

export function debounce(fn, ms) {
  let t;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  d.cancel = () => clearTimeout(t);
  d.flush = (...a) => { clearTimeout(t); fn(...a); };
  return d;
}

// Moves picked for comparison, kept for this browser tab only (not a favourites feature).
const SEL_KEY = 'sf6lab.compare';
export const Selection = {
  get() { try { return JSON.parse(sessionStorage.getItem(SEL_KEY) || '[]').filter((id) => App.byId[id]); } catch { return []; } },
  set(ids) { sessionStorage.setItem(SEL_KEY, JSON.stringify([...new Set(ids)])); document.dispatchEvent(new Event('selchange')); },
  toggle(id) { const s = new Set(this.get()); if (s.has(id)) s.delete(id); else s.add(id); this.set([...s]); },
  add(ids) { this.set([...this.get(), ...ids]); },
  remove(id) { this.set(this.get().filter((x) => x !== id)); },
  has(id) { return this.get().includes(id); },
  clear() { this.set([]); },
};

// Listen to a document event only while `node` stays in the page.
export function onWhileMounted(node, type, fn) {
  const h = (e) => {
    if (!node.isConnected && node.dataset.mounted) { document.removeEventListener(type, h); return; }
    if (node.isConnected) node.dataset.mounted = '1';
    fn(e);
  };
  document.addEventListener(type, h);
  return h;
}

// Parse a frame value typed by a person: full-width digits, any minus sign, a trailing F. Never guesses.
export function parseIntInput(s) {
  const raw = String(s ?? '');
  const t = raw.normalize('NFKC').replace(/[−–—ー‐－]/g, '-').replace(/\s+/g, '').replace(/f$/i, '');
  if (t === '') return { ok: false, empty: true };
  if (!/^[+-]?\d+$/.test(t)) return { ok: false, empty: false, msg: `「${raw}」は整数として読めません。例：-12、4` };
  return { ok: true, n: Number(t) };
}

// Text input for a (possibly negative) integer, with a ± button because phone number pads often lack a minus key.
export function intInput({ value = '', label, placeholder = '', signed = true, onInput, width }) {
  const input = el('input', { type: 'text', inputmode: signed ? 'text' : 'numeric', enterkeyhint: 'done', autocomplete: 'off',
    value: value ?? '', placeholder, 'aria-label': label, style: width ? { width } : null });
  input.addEventListener('input', () => onInput && onInput(input.value));
  const parts = [input];
  if (signed) {
    parts.push(el('button', { type: 'button', class: 'btn pm', title: '正負を切り替え', 'aria-label': `${label}の正負を切り替え`, onclick: () => {
      const p = parseIntInput(input.value);
      input.value = p.ok ? String(-p.n) : (input.value.trim().startsWith('-') ? input.value.trim().slice(1) : '-' + input.value.trim());
      input.dispatchEvent(new Event('input'));
      input.focus();
    } }, '±'));
  }
  return { input, parts };
}

export async function copyUrl(btn) {
  const t = btn.textContent;
  try {
    await navigator.clipboard.writeText(location.href);
    btn.textContent = 'URLをコピーしました';
  } catch {
    window.prompt('このURLをコピーしてください', location.href);
  }
  setTimeout(() => { btn.textContent = t; }, 1600);
}

export function officialLink(m, text = '公式フレーム表') {
  return el('a', { href: m.url, target: '_blank', rel: 'noopener noreferrer' }, text);
}

export function seg(options, value, onChange, label) {
  const g = el('div', { class: 'seg', role: 'group', 'aria-label': label });
  for (const [v, t] of options) {
    g.append(el('button', { type: 'button', 'aria-pressed': String(v === value), onclick: () => {
      for (const b of g.children) b.setAttribute('aria-pressed', String(b.dataset.v === String(v)));
      onChange(v);
    }, dataset: { v: String(v) } }, t));
  }
  return g;
}

export function chip(text, pressed, onClick, extra = {}) {
  return el('button', { type: 'button', class: 'chip', 'aria-pressed': String(!!pressed), onclick: onClick, ...extra }, text);
}
