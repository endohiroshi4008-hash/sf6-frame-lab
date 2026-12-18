// Human-readable descriptions of a query, and the mapping between the quick search bar and the query tree.
// The query tree (engine.js) is the single source of truth and is what goes into the URL.
import { FIELD } from '../fields.js';
import { MULTI_MODES } from '../engine.js';
import { charName, KIND_LABELS } from './common.js';

const UNIT = new Set(['startup', 'hit', 'guard', 'total', 'act_first', 'act_last', 'landing', 'inv_first', 'inv_last', 'recovery']);
const fmt = (field, s) => {
  const t = String(s).trim().normalize('NFKC').replace(/[−–—ー‐－]/g, '-');
  if (t === '') return '？';
  const n = Number(t);
  const shown = Number.isFinite(n) && (field === 'hit' || field === 'guard') && n > 0 ? `+${n}` : (Number.isFinite(n) ? String(n) : t);
  return shown + (UNIT.has(field) ? 'F' : '');
};

const setVal = (field, v) => (field === 'ch' ? charName(v) : v);

export function isNegative(node) {
  if (node.not) return true;
  if (node.type === 'group') return false;
  return node.op === 'none' || node.op === 'ncontains' || node.op === 'neq' || node.op === 'ne' || node.op === 'outside';
}

// One condition → short text, e.g. 「ガード −12F～−9F」.
export function describeCond(c) {
  const f = FIELD[c.field];
  if (!f) return '（不明な条件）';
  const L = f.label;
  let s;
  if (f.type === 'num') {
    const a = fmt(c.field, c.a), b = fmt(c.field, c.b);
    switch (c.op) {
      case 'between': s = `${L} ${a}～${b}`; break;
      case 'outside': s = `${L} ${a}～${b} の範囲外`; break;
      case 'ge': s = `${L} ${a}以上`; break;
      case 'le': s = `${L} ${a}以下`; break;
      case 'gt': s = `${L} ${a}より大きい`; break;
      case 'lt': s = `${L} ${a}より小さい`; break;
      case 'eq': s = `${L} ${a}`; break;
      case 'ne': s = `${L} ${a}以外`; break;
      case 'is': s = `${L}が「${(c.kinds || []).map((k) => KIND_LABELS[k]).join('・') || '（未選択）'}」`; break;
      default: s = L;
    }
    const extra = [];
    if (c.op !== 'is' && c.mode && c.mode !== 'single') extra.push(`範囲・複数値は${MULTI_MODES[c.mode]}`);
    if (c.op !== 'is' && c.ann) extra.push('※付きも含む');
    if (c.src === 'official') extra.push('公式表記の値のみ');
    if (extra.length) s += `（${extra.join('、')}）`;
  } else if (f.type === 'text') {
    const v = String(c.a ?? '').trim() || '？';
    const ops = { contains: `に「${v}」を含む`, ncontains: `に「${v}」を含まない`, eq: `が「${v}」`, neq: `が「${v}」以外`, prefix: `が「${v}」で始まる` };
    s = L + (ops[c.op] || '');
  } else {
    const vals = (c.vals || []).map((v) => setVal(c.field, v));
    const list = vals.join('・') || '（未選択）';
    if (c.op === 'all') s = `${L}が ${list} をすべて含む`;
    else if (c.op === 'none') s = `${L}が ${list} 以外`;
    else s = vals.length > 1 ? `${L}が ${list} のいずれか` : `${L}が ${list}`;
  }
  return c.not ? `除外：${s}` : s;
}

export function describe(node, depth = 0) {
  if (!node) return '';
  if (node.type !== 'group') return describeCond(node);
  const items = (node.items || []).map((n) => describe(n, depth + 1)).filter(Boolean);
  if (!items.length) return depth ? '（空のグループ）' : '';
  const joined = items.length === 1 ? items[0] : (node.op === 'or' ? 'いずれかを満たす：' : 'すべて満たす：') + items.map((t) => `［${t}］`).join(node.op === 'or' ? ' または ' : ' かつ ');
  return node.not ? `除外：${joined}` : joined;
}

// Is a condition complete enough to take effect? (The engine ignores incomplete ones.)
export function isComplete(c) {
  if (c.type === 'group') return (c.items || []).some(isComplete);
  const f = FIELD[c.field];
  if (!f) return false;
  if (f.type === 'num') {
    if (c.op === 'is') return (c.kinds || []).length > 0;
    const ok = (x) => String(x ?? '').trim() !== '' && Number.isFinite(Number(String(x).normalize('NFKC').replace(/[−–—ー‐－]/g, '-')));
    return ok(c.a) && (c.op === 'between' || c.op === 'outside' ? ok(c.b) : true);
  }
  if (f.type === 'text') return String(c.a ?? '').trim() !== '';
  return (c.vals || []).length > 0;
}

// ---------- quick bar mapping ----------
// The quick bar edits these top-level AND items: text (name or command), characters, categories, startup and guard ranges.
const isPlainNum = (c, field) => c.type !== 'group' && c.field === field && !c.not && ['between', 'ge', 'le', 'eq'].includes(c.op)
  && (!c.mode || c.mode === 'single') && !c.ann && !c.src;

export function readQuick(q) {
  const out = { text: null, ch: null, cat: null, startup: null, guard: null };
  if (!q || q.type !== 'group' || q.op !== 'and' || q.not) return out;
  for (const it of q.items) {
    if (!out.text && it.type === 'group' && it.quick === 'text') out.text = it;
    else if (!out.ch && it.field === 'ch' && it.op === 'any' && !it.not) out.ch = it;
    else if (!out.cat && it.field === 'cat' && it.op === 'any' && !it.not) out.cat = it;
    else if (!out.startup && isPlainNum(it, 'startup')) out.startup = it;
    else if (!out.guard && isPlainNum(it, 'guard')) out.guard = it;
  }
  return out;
}

// Make sure the root is a plain AND group so quick items can sit at the top level.
export function andRoot(st) {
  const q = st.q;
  if (q.type === 'group' && q.op === 'and' && !q.not) return q;
  st.q = { type: 'group', op: 'and', items: q.items && q.items.length ? [q] : [] };
  return st.q;
}

export function setQuickItem(st, kind, item) {
  const root = andRoot(st);
  const cur = readQuick(root)[kind];
  const i = cur ? root.items.indexOf(cur) : -1;
  if (!item) { if (i >= 0) root.items.splice(i, 1); return; }
  if (i >= 0) root.items[i] = item; else root.items.push(item);
}

export function textItem(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  return { type: 'group', op: 'or', quick: 'text', items: [{ field: 'name', op: 'contains', a: t }, { field: 'cmd', op: 'contains', a: t }] };
}

// Range strings → condition. Returns {item} or {error}. Inclusive at both ends; one side may be empty.
export function rangeItem(field, minS, maxS, parse) {
  const a = parse(minS), b = parse(maxS);
  if (!a.ok && !a.empty) return { error: a.msg };
  if (!b.ok && !b.empty) return { error: b.msg };
  if (a.empty && b.empty) return { item: null };
  if (a.ok && b.ok) {
    if (a.n > b.n) return { error: `下限（${a.n}）が上限（${b.n}）より大きいため、検索に使っていません。`, swap: true };
    if (a.n === b.n) return { item: { field, op: 'eq', a: String(a.n), b: '', mode: 'single', ann: false } };
    return { item: { field, op: 'between', a: String(a.n), b: String(b.n), mode: 'single', ann: false } };
  }
  if (a.ok) return { item: { field, op: 'ge', a: String(a.n), b: '', mode: 'single', ann: false } };
  return { item: { field, op: 'le', a: String(b.n), b: '', mode: 'single', ann: false } };
}

// Condition → [min, max] strings for the range inputs.
export function rangeStrings(c) {
  if (!c) return ['', ''];
  if (c.op === 'between') return [String(c.a ?? ''), String(c.b ?? '')];
  if (c.op === 'eq') return [String(c.a ?? ''), String(c.a ?? '')];
  if (c.op === 'ge') return [String(c.a ?? ''), ''];
  if (c.op === 'le') return ['', String(c.a ?? '')];
  return ['', ''];
}
