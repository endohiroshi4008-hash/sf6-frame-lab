// Search engine: condition evaluation with three-valued (Kleene) logic, sorting, grouping.
// TRUE = 1, FALSE = 0, UNKNOWN = null. A row is shown only when the whole query is TRUE.
// Values that are blank, "ー", D, text, unverified, ※-annotated (unless allowed) or ranges/multiple
// values (unless a mode for them is chosen) give UNKNOWN for numeric comparisons, so negation
// (NOT, 不一致, 範囲外) never turns missing data into a match.
import { FIELD } from './fields.js';

export const T = 1, F = 0, U = null;

export const NUM_OPS = {
  eq: { label: '＝ 一致', arity: 1, test: (x, a) => x === a },
  ne: { label: '≠ 不一致', arity: 1, test: (x, a) => x !== a },
  ge: { label: '≧ 以上', arity: 1, test: (x, a) => x >= a },
  le: { label: '≦ 以下', arity: 1, test: (x, a) => x <= a },
  gt: { label: '＞ より大きい', arity: 1, test: (x, a) => x > a },
  lt: { label: '＜ より小さい', arity: 1, test: (x, a) => x < a },
  between: { label: '範囲内（両端を含む）', arity: 2, test: (x, a, b) => x >= Math.min(a, b) && x <= Math.max(a, b) },
  outside: { label: '範囲外', arity: 2, test: (x, a, b) => x < Math.min(a, b) || x > Math.max(a, b) },
  is: { label: '値の状態', arity: 0 },
};

export const MULTI_MODES = {
  single: '単一の数値のみ（範囲・複数値は対象外）',
  any: 'いずれかの値が一致',
  all: 'すべての値が一致',
  min: '最小値で判定',
  max: '最大値で判定',
};

export const TEXT_OPS = {
  contains: '含む',
  ncontains: '含まない',
  eq: '完全一致',
  neq: '完全一致しない',
  prefix: 'で始まる',
};

export const SET_OPS = {
  any: 'いずれかを含む',
  all: 'すべてを含む',
  none: 'いずれも含まない',
};

export function not3(x) { return x === U ? U : x === T ? F : T; }
export function and3(xs) {
  let unk = false;
  for (const x of xs) { if (x === F) return F; if (x === U) unk = true; }
  return unk ? U : T;
}
export function or3(xs) {
  let unk = false;
  for (const x of xs) { if (x === T) return T; if (x === U) unk = true; }
  return unk ? U : F;
}

function toNum(s) {
  if (s === '' || s === null || s === undefined) return NaN;
  const n = Number(String(s).replace(/[－−]/g, '-').trim());
  return Number.isFinite(n) ? n : NaN;
}

// Evaluate one numeric condition on a value object.
export function evalNum(cond, val) {
  if (cond.op === 'is') {
    const kinds = cond.kinds || [];
    if (!kinds.length) return T;
    const hit = kinds.some((k) => (k === 'ann' ? val.a : val.k === k));
    return hit ? T : F;
  }
  const op = NUM_OPS[cond.op];
  if (!op) return U;
  const a = toNum(cond.a), b = toNum(cond.b);
  if (Number.isNaN(a) || (op.arity === 2 && Number.isNaN(b))) return T; // incomplete condition: ignored
  if (val.a && !cond.ann) return U;
  if (cond.src === 'official' && val.src && val.src !== 'official') return U;
  const t = (x) => (op.test(x, a, b) ? T : F);
  if (val.k === 'num') return t(val.v[0]);
  if (val.k === 'range' || val.k === 'multi') {
    const mode = cond.mode || 'single';
    if (mode === 'single') return U;
    let xs = val.v;
    if (val.k === 'range') {
      xs = [];
      for (let i = val.v[0]; i <= val.v[1]; i++) xs.push(i);
    }
    if (mode === 'min') return t(Math.min(...xs));
    if (mode === 'max') return t(Math.max(...xs));
    if (mode === 'any') return xs.some((x) => op.test(x, a, b)) ? T : F;
    if (mode === 'all') return xs.every((x) => op.test(x, a, b)) ? T : F;
    return U;
  }
  return U; // blank, dash, kd, text, none, unverified
}

export function normText(s) {
  return String(s ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function evalText(cond, text) {
  const q = normText(cond.a);
  if (q === '') return T; // incomplete condition: ignored
  const s = normText(text);
  switch (cond.op) {
    case 'contains': return s.includes(q) ? T : F;
    case 'ncontains': return s.includes(q) ? F : T;
    case 'eq': return s === q ? T : F;
    case 'neq': return s === q ? F : T;
    case 'prefix': return s.startsWith(q) ? T : F;
    default: return U;
  }
}

export function evalSet(cond, vals) {
  const sel = cond.vals || [];
  if (!sel.length) return T; // nothing selected: ignored
  switch (cond.op) {
    case 'any': return sel.some((v) => vals.includes(v)) ? T : F;
    case 'all': return sel.every((v) => vals.includes(v)) ? T : F;
    case 'none': return sel.some((v) => vals.includes(v)) ? F : T;
    default: return U;
  }
}

export function evalCond(cond, move) {
  const f = FIELD[cond.field];
  if (!f) return U;
  let r;
  if (f.type === 'num') r = evalNum(cond, f.get(move));
  else if (f.type === 'text') r = evalText(cond, f.get(move));
  else r = evalSet(cond, f.get(move));
  return cond.not ? not3(r) : r;
}

// node: {type:'group', op:'and'|'or', not?, items:[...]} or a condition {field, op, ...}
export function evalNode(node, move) {
  if (!node) return T;
  if (node.type === 'group') {
    const rs = (node.items || []).map((n) => evalNode(n, move));
    const r = rs.length === 0 ? T : node.op === 'or' ? or3(rs) : and3(rs);
    return node.not ? not3(r) : r;
  }
  return evalCond(node, move);
}

export function filterMoves(moves, query) {
  return moves.filter((m) => evalNode(query, m) === T);
}

// Sort key of a numeric value: plain number first; for ranges / multiple values the smallest value
// (ascending) or the largest (descending). Non-numeric values always go last.
function numKey(val, dir) {
  if (val.k === 'num') return val.v[0];
  if (val.k === 'range' || val.k === 'multi') return dir === 'desc' ? Math.max(...val.v) : Math.min(...val.v);
  return null;
}

export function sortKeyOf(field, move, dir) {
  const f = FIELD[field];
  if (!f) return null;
  const v = f.get(move);
  if (f.type === 'num') return numKey(v, dir);
  if (f.type === 'set') return v.length ? v.join('・') : null;
  return v === '' ? null : v;
}

const collator = new Intl.Collator('ja');

export function sortMoves(moves, sorts, opts = {}) {
  const order = opts.charOrder || {};
  const list = moves.slice();
  const keys = (sorts || []).filter((s) => FIELD[s.field]);
  list.sort((x, y) => {
    for (const s of keys) {
      const dir = s.dir === 'desc' ? 'desc' : 'asc';
      let kx = sortKeyOf(s.field, x, dir), ky = sortKeyOf(s.field, y, dir);
      if (s.field === 'ch') { kx = order[x.ch] ?? kx; ky = order[y.ch] ?? ky; }
      if (kx === null && ky === null) continue;
      if (kx === null) return 1; // missing values last, in both directions
      if (ky === null) return -1;
      let c;
      if (typeof kx === 'number' && typeof ky === 'number') c = kx - ky;
      else c = collator.compare(String(kx), String(ky));
      if (c !== 0) return dir === 'desc' ? -c : c;
    }
    // stable fallback: character order then official row order
    const cx = order[x.ch] ?? 0, cy = order[y.ch] ?? 0;
    if (cx !== cy) return cx - cy;
    return x.row - y.row;
  });
  return list;
}

export function groupMoves(moves, by, labelOf = (k) => k) {
  if (!by) return [{ key: null, label: null, moves }];
  const groups = new Map();
  for (const m of moves) {
    const k = by === 'ch' ? m.ch : m.cat;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(m);
  }
  return [...groups.entries()].map(([key, ms]) => ({ key, label: labelOf(key), moves: ms }));
}

// Count how many conditions a query holds (for UI).
export function countConds(node) {
  if (!node) return 0;
  if (node.type === 'group') return (node.items || []).reduce((s, n) => s + countConds(n), 0);
  return 1;
}

export function newCond(field) {
  const f = FIELD[field];
  if (!f) throw new Error('unknown field ' + field);
  if (f.type === 'num') return { field, op: 'between', a: '', b: '', mode: 'single', ann: false };
  if (f.type === 'text') return { field, op: 'contains', a: '' };
  return { field, op: 'any', vals: [] };
}

export function emptyQuery() {
  return { type: 'group', op: 'and', items: [] };
}
