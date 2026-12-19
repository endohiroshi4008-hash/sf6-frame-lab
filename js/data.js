// Data layer: indexes the official frame data and answers the questions the screens ask.
// Pure functions only (no DOM), so they can be tested with node:test.

export const BUTTONS = ['弱P', '中P', '強P', '弱K', '中K', '強K'];
export const STANCES = ['立ち', 'しゃがみ', 'ジャンプ'];

const NORMAL_RE = /^(垂直ジャンプ|立ち|しゃがみ|ジャンプ)(弱|中|強)(P|K)/;
const VARIANT_TAIL_RE = /[（(]((?:ホールド|最大溜め|溜め|Lv\s*\d+|\d+段目|飛び道具|[^）)]*?版)[^）)]*)[）)]\s*$/;

// Split a move name into the "thing" a player means (group key) and what makes this row one version of it.
export function groupOf(m) {
  let n = m.name.replace(/\s+/g, ' ').trim();
  const tags = [];
  let mm;
  while ((mm = n.match(/^(?:\[([^\]]+)\]|【([^】]+)】)\s*/))) { tags.push(mm[1] || mm[2]); n = n.slice(mm[0].length); }
  const normal = m.cat === '通常技' ? n.match(NORMAL_RE) : null;
  if (normal) {
    let rest = n.slice(normal[0].length).trim();
    let t;
    while ((t = rest.match(VARIANT_TAIL_RE)) && rest.replace(t[0], '').trim()) { tags.push(t[1]); rest = rest.replace(t[0], '').trim(); }
    const nick = rest.replace(/^[（(]\s*|\s*[）)]$/g, '').trim();
    return { key: normal[0], stance: normal[1], button: normal[2] + normal[3], nick, tags };
  }
  while ((mm = n.match(/^(弱|中|強|OD)\s+/))) { tags.push(mm[1]); n = n.slice(mm[0].length); }
  let t;
  while ((t = n.match(VARIANT_TAIL_RE)) && n.replace(t[0], '').trim()) { tags.push(t[1]); n = n.replace(t[0], '').trim(); }
  return { key: n, stance: null, button: null, nick: '', tags };
}

export function variantLabel(g) {
  if (g && g._label) return g._label;
  return g.tags.length ? g.tags.join(' ') : '通常';
}

const STRENGTH_ORDER = { 弱: 1, 中: 2, 強: 3, OD: 4 };
function variantRank(g) {
  let r = 0;
  for (const t of g.tags) r = r * 10 + (STRENGTH_ORDER[t] || (/^Lv\s*(\d)/.test(t) ? +t.match(/\d/)[0] : 5));
  return r;
}

// Which section of the move picker a move belongs to.
export function sectionOf(m) {
  if (m.cat === '通常技') return 'normal';
  if (m.cat === '特殊技') return 'unique';
  if (m.cat === '必殺技') return 'special';
  if (m.cat === 'スーパーアーツ') return 'super';
  if (m.cat === '通常投げ') return 'throw';
  return 'system';
}
export const SECTION_LABEL = {
  normal: '通常技', unique: '特殊技', special: '必殺技', super: 'SA', throw: '投げ', system: '共通システム',
};

export function buildIndex(data) {
  const byId = new Map();
  const byChar = new Map();
  const chars = data.characters.map((c) => ({ ...c, available: c.status !== 'frame_data_not_published' && (c.rows || 0) > 0 }));
  for (const c of chars) byChar.set(c.id, { char: c, moves: [], groups: new Map() });
  for (const m of data.moves) {
    const g = groupOf(m);
    m._g = g;
    m._section = sectionOf(m);
    byId.set(m.id, m);
    const entry = byChar.get(m.ch);
    if (!entry) continue;
    entry.moves.push(m);
    const gk = m._section + '|' + g.key;
    if (!entry.groups.has(gk)) entry.groups.set(gk, { key: g.key, section: m._section, moves: [] });
    entry.groups.get(gk).moves.push(m);
  }
  for (const e of byChar.values()) {
    for (const grp of e.groups.values()) {
      grp.moves.sort((a, b) => variantRank(a._g) - variantRank(b._g) || a.row - b.row);
      // Versions that would read the same get the condition or command that tells them apart.
      const labels = grp.moves.map((m) => variantLabel(m._g));
      grp.moves.forEach((m, i) => {
        if (labels.filter((l) => l === labels[i]).length < 2) return;
        const cmd = commandText(m);
        const cond = (cmd.match(/^（([^）]+)）/) || [])[1];
        const extra = cond ? cond.replace(/に$/, '') : cmd;
        m._g._label = labels[i] === '通常' ? extra : `${labels[i]}・${extra}`;
      });
    }
  }
  return { data, chars, byId, byChar };
}

export function charById(index, id) {
  return index.byChar.get(id)?.char || null;
}

export function groupForMove(index, m) {
  return index.byChar.get(m.ch)?.groups.get(m._section + '|' + m._g.key) || null;
}

// Grid of normals: stance -> button -> group (or null).
export function normalGrid(index, ch) {
  const e = index.byChar.get(ch);
  const grid = {};
  for (const s of STANCES) { grid[s] = {}; for (const b of BUTTONS) grid[s][b] = null; }
  if (!e) return grid;
  for (const grp of e.groups.values()) {
    if (grp.section !== 'normal') continue;
    const g = grp.moves[0]._g;
    if (g.stance && grid[g.stance]) grid[g.stance][g.button] = grp;
  }
  return grid;
}

// Groups of one section in the official order.
export function groupsIn(index, ch, section) {
  const e = index.byChar.get(ch);
  if (!e) return [];
  const list = [...e.groups.values()].filter((g) => g.section === section);
  if (section === 'normal') return list.filter((g) => !g.moves[0]._g.stance || g.moves[0]._g.stance === '垂直ジャンプ');
  return list.sort((a, b) => a.moves[0].row - b.moves[0].row);
}

// ---------- values ----------

export function num(val) {
  if (!val || val.k !== 'num') return null;
  return val.v[0];
}

// Text for a value object, from the official notation where the parsed value is not a single number.
export function showValue(m, key) {
  const raw = (m.raw[RAW_KEY[key]] ?? '').trim();
  const val = m.f[key];
  if (val && val.k === 'kd') return { text: 'ダウン', tone: 'kd', raw };
  if (val && val.k === 'num') {
    const n = val.v[0];
    const signed = key === 'guard' || key === 'hit';
    return { text: (signed && n > 0 ? '+' : '') + n + (val.a ? '※' : ''), n, tone: signed ? tone(n) : '', raw };
  }
  if (!raw || raw === '-') return { text: '—', tone: 'none', raw };
  return { text: raw, tone: '', raw };
}

export const RAW_KEY = {
  startup: 'startup', recovery: 'recovery', hit: 'hit_advantage', guard: 'guard_advantage', damage: 'damage',
  dgh: 'drive_gain_hit', dlg: 'drive_loss_guard', dlp: 'drive_loss_punish', sa: 'sa_gain',
};

export function tone(n) {
  if (n == null) return '';
  if (n >= 1) return 'plus';
  if (n === 0) return 'even';
  if (n >= -3) return 'minus';
  return 'punish';
}

// ---------- how a move can be started ----------

export function commandText(m) {
  return m.cmd.tok.length ? m.cmd.tok.map((t) => t[1]).join('') : (m.cmd.text || '');
}

// True when the move can be pressed from a plain standing/crouching state on the ground.
export function fromNeutral(m) {
  if (m._section === 'system') return false;
  const s = commandText(m);
  if (/ジャンプ|頂点|中に|後に|攻撃前に|自動派生|ガード中|起き上がり|パリィ|暗転|入力なし|ストック|酔いLv/.test(s)) return false;
  if (m._g.stance === 'ジャンプ' || m._g.stance === '垂直ジャンプ') return false;
  if (/^(ジャンプ|空中)/.test(m._g.key)) return false;
  // Follow-ups written with ▶ (target combos after the first hit) cannot start a punish.
  if (m.cmd.tok.some((t) => t[1] === '▶')) return false;
  return true;
}

export function meterOf(m) {
  if (m._section === 'super') return 'SA';
  if (m._g.tags.includes('OD')) return 'OD';
  return '';
}

function damageOf(m) {
  const d = m.f.damage;
  if (!d || !d.v.length) return 0;
  return Math.max(...d.v);
}

// ---------- punish ----------

// Moves of `punisherCh` that start in time after a move that leaves the attacker at `adv` on guard.
// Frame-wise only: distance, pushback and hitbox shapes are not in the data.
export function punishers(index, punisherCh, adv, { limit = 5 } = {}) {
  const window = -adv;
  const e = index.byChar.get(punisherCh);
  if (!e || !(window > 0)) return { window, list: [], fastest: null };
  const list = [];
  let fastest = null;
  for (const m of e.moves) {
    const s = m.f.startup;
    if (!s || s.k !== 'num' || s.a) continue;
    if (!fromNeutral(m)) continue;
    if (damageOf(m) <= 0) continue;
    const st = s.v[0];
    if (!fastest || st < fastest.startup) fastest = { move: m, startup: st };
    if (st <= window) list.push({ move: m, startup: st, damage: damageOf(m), meter: meterOf(m) });
  }
  // Best first: no-meter moves by damage, then OD, then SA.
  const rank = { '': 0, OD: 1, SA: 2 };
  list.sort((a, b) => rank[a.meter] - rank[b.meter] || b.damage - a.damage || a.startup - b.startup);
  const all = list.length;
  return { window, list: limit ? list.slice(0, limit) : list, all, fastest };
}

export function fastestStartup(index, ch) {
  const r = punishers(index, ch, -999, { limit: 0 });
  return r.fastest ? r.fastest.startup : null;
}

// Own normals that link after a hit with advantage `adv` (startup <= adv).
export function linksAfter(index, ch, adv, limit = 4) {
  const e = index.byChar.get(ch);
  if (!e || adv == null || adv < 1) return [];
  const out = [];
  for (const m of e.moves) {
    if (m._section !== 'normal' || !fromNeutral(m)) continue;
    const st = num(m.f.startup);
    if (st == null || m.f.startup.a || st > adv) continue;
    out.push({ move: m, startup: st, damage: damageOf(m) });
  }
  out.sort((a, b) => b.damage - a.damage || a.startup - b.startup);
  return out.slice(0, limit);
}

// ---------- matchup summary for the opponent ----------

export function matchup(index, oppCh, myCh) {
  const e = index.byChar.get(oppCh);
  if (!e) return null;
  const myFast = myCh ? fastestStartup(index, myCh) : null;
  const punishable = [];
  const safePlus = [];
  const quick = [];
  for (const m of e.moves) {
    if (!fromNeutral(m)) continue;
    const g = num(m.f.guard);
    const st = num(m.f.startup);
    if (st != null && !m.f.startup.a && damageOf(m) > 0) quick.push({ move: m, startup: st });
    if (g == null) continue;
    if (myFast != null && -g >= myFast) {
      const p = punishers(index, myCh, g, { limit: 1 });
      punishable.push({ move: m, guard: g, best: p.list[0] || null });
    } else if (g >= 1) {
      safePlus.push({ move: m, guard: g });
    }
  }
  punishable.sort((a, b) => a.guard - b.guard || a.move.row - b.move.row);
  safePlus.sort((a, b) => b.guard - a.guard || a.move.row - b.move.row);
  quick.sort((a, b) => a.startup - b.startup || a.move.row - b.move.row);
  return { myFast, punishable, safePlus, quick: quick.slice(0, 6) };
}

// ---------- search ----------

const DIGIT_DIR = { 1: '↙', 2: '↓', 3: '↘', 4: '←', 6: '→', 7: '↖', 8: '↑', 9: '↗' };
const BTN_EN = { LP: '弱P', MP: '中P', HP: '強P', LK: '弱K', MK: '中K', HK: '強K' };

export function normalizeText(s) {
  return s.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
    .replace(/[（）()［］\[\]・]/g, '');
}

// Turn what a player types ("中足", "2MK", "236P", "大P", "屈強K") into search terms.
export function parseQuery(q) {
  let s = q.normalize('NFKC').trim().toUpperCase().replace(/\s+/g, '');
  const out = { text: '', stance: null, button: null, dirs: null, btnKind: null, strength: null };
  if (!s) return out;
  s = s.replace(/大/g, '強').replace(/小/g, '弱');
  for (const [en, jp] of Object.entries(BTN_EN)) s = s.replace(new RegExp(en, 'g'), jp);
  // slang: 中足 = しゃがみ中K, 足払い
  let m = s.match(/^(弱|中|強)足$/);
  if (m) return { ...out, stance: 'しゃがみ', button: m[1] + 'K', text: '' };
  m = s.match(/^(屈|しゃがみ|2|C\.?|CR\.?)(弱|中|強)(P|K)$/);
  if (m) return { ...out, stance: 'しゃがみ', button: m[2] + m[3] };
  m = s.match(/^(立ち?|5|S\.?|ST\.?|近|遠)(弱|中|強)(P|K)$/);
  if (m) return { ...out, stance: '立ち', button: m[2] + m[3] };
  m = s.match(/^(J\.?|ジャンプ|飛び|8|9|7)(弱|中|強)(P|K)$/);
  if (m) return { ...out, stance: 'ジャンプ', button: m[2] + m[3] };
  m = s.match(/^(弱|中|強)(P|K)$/);
  if (m) return { ...out, button: m[1] + m[2] };
  m = s.match(/^([1-9]{2,})(弱|中|強|OD)?(P|K|PP|KK)?$/);
  if (m) {
    const dirs = [...m[1]].filter((d) => d !== '5').map((d) => DIGIT_DIR[d]).join('');
    return { ...out, dirs, btnKind: m[3] ? m[3][0] : null, strength: m[2] || null };
  }
  return { ...out, text: normalizeText(q.replace(/大/g, '強').replace(/小/g, '弱')) };
}

function dirsOf(m) {
  return m.cmd.tok.filter((t) => t[0] === 'd' && /[↙↓↘←→↖↑↗]/.test(t[1])).map((t) => t[1]).join('');
}

export function search(index, ch, q, limit = 20) {
  const p = parseQuery(q);
  const e = index.byChar.get(ch);
  if (!e || !q.trim()) return [];
  const hits = [];
  for (const m of e.moves) {
    let score = 0;
    const g = m._g;
    if (p.button) {
      if (g.button !== p.button) continue;
      if (p.stance && g.stance !== p.stance) continue;
      score = (g.stance === '立ち' ? 3 : 2) - g.tags.length * 0.1;
    } else if (p.dirs) {
      const d = dirsOf(m);
      if (!d.endsWith(p.dirs) && d !== p.dirs) continue;
      const btns = m.cmd.tok.filter((t) => t[0] === 'b').map((t) => t[1]);
      if (p.btnKind && !btns.some((b) => b.endsWith(p.btnKind))) continue;
      if (p.strength === 'OD' && !g.tags.includes('OD')) continue;
      if (p.strength && p.strength !== 'OD' && !g.tags.includes(p.strength) && !btns.includes(p.strength + p.btnKind)) continue;
      score = d === p.dirs ? 3 : 2;
    } else {
      const name = normalizeText(m.name);
      const key = normalizeText(g.key);
      const nick = normalizeText(g.nick || '');
      if (key === p.text) score = 5;
      else if (name.startsWith(p.text) || key.startsWith(p.text)) score = 4;
      else if (name.includes(p.text)) score = 3;
      else if (nick && nick.includes(p.text)) score = 2;
      else continue;
    }
    hits.push({ move: m, score });
  }
  hits.sort((a, b) => b.score - a.score || a.move.row - b.move.row);
  return hits.slice(0, limit).map((h) => h.move);
}

// ---------- detail rows ----------

export const FIELDS = [
  { key: 'startup', label: '発生' },
  { key: 'guard', label: 'ガード' },
  { key: 'hit', label: 'ヒット' },
  { key: 'active', label: '持続' },
  { key: 'recovery', label: '硬直' },
  { key: 'total', label: '全体' },
  { key: 'damage', label: 'ダメージ' },
  { key: 'cancel', label: 'キャンセル' },
  { key: 'attribute', label: '属性' },
  { key: 'dgh', label: 'Dゲージ増加（ヒット）' },
  { key: 'dlg', label: 'Dゲージ減少（ガード）' },
  { key: 'dlp', label: 'Dゲージ減少（PC）' },
  { key: 'sa', label: 'SAゲージ増加' },
  { key: 'scaling', label: 'コンボ補正' },
];
export const DEFAULT_FIELDS = ['startup', 'guard', 'hit'];

export function fieldValue(m, key) {
  switch (key) {
    case 'active': {
      const raw = (m.raw.active || '').trim();
      if (m.act && m.act.unverified) return { text: raw || '—', tone: raw ? '' : 'none', note: '内訳は公式で未確認' };
      return { text: raw || '—', tone: raw ? '' : 'none' };
    }
    case 'total': {
      const t = m.total;
      if (!t || t.src === 'none' || t.v == null) return { text: '—', tone: 'none' };
      return { text: String(t.v) + (t.a ? '※' : ''), tone: '', note: t.src === 'computed' ? `計算値：${t.formula}` : '公式の「全体」表記' };
    }
    case 'cancel': {
      const raw = (m.raw.cancel || '').trim();
      return { text: raw || '—', tone: raw ? '' : 'none' };
    }
    case 'attribute': {
      const raw = (m.raw.attribute || '').trim();
      return { text: raw || '—', tone: raw ? '' : 'none' };
    }
    case 'scaling': {
      const raw = (m.raw.combo_scaling || '').trim();
      return { text: raw || '—', tone: raw ? '' : 'none' };
    }
    default:
      return showValue(m, key);
  }
}
