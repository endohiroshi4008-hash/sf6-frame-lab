// Field definitions: what can be searched, sorted, shown and compared.
// Every field reads from a move record of data/sf6.json. Official display strings stay in move.raw.
// Numeric getters return a value object {k, v, a}:
//   k: num | range | multi | kd | blank | dash | text | none | unverified
//   v: numbers (num: [x], range: [min, max], multi: listed values)
//   a: true when the official cell carries ※ (conditional, see notes)

export const KIND_LABELS = {
  num: '数値',
  range: '範囲（～）',
  multi: '複数の値（※併記）',
  kd: 'ダウン（D）',
  blank: '空欄',
  dash: 'ー（公式表記）',
  text: '数値以外の表記',
  none: '該当欄なし',
  unverified: '未取得（詳細なし）',
  ann: '※付き',
};

const BLANK = { k: 'blank', v: [], a: false };
const one = (x) => (x === null || x === undefined ? BLANK : { k: 'num', v: [x], a: false });

function scalingField(key) {
  return (m) => {
    const e = m.sc && m.sc[key];
    if (!e || !e.v.length) return { k: 'blank', v: [], a: false };
    return e.v.length === 1 ? { k: 'num', v: e.v, a: e.a } : { k: 'multi', v: e.v, a: e.a };
  };
}

function activeField(part) {
  return (m) => {
    const a = m.act;
    if (a.unverified) return { k: 'unverified', v: [], a: false };
    const x = a[part];
    if (x === null || x === undefined) {
      if (m.raw.active === '') return BLANK;
      return { k: 'text', v: [], a: m.raw.active.includes('※') };
    }
    return { k: 'num', v: [x], a: false };
  };
}

function invField(which) {
  return (m) => {
    const items = (m.inv || []).filter((i) => !i.cond);
    if (!items.length) return { k: 'none', v: [], a: false };
    const vals = items.flatMap((i) => i.iv.map((iv) => (which === 'first' ? iv[0] : iv[1])));
    const uniq = [...new Set(vals)].sort((x, y) => x - y);
    return uniq.length === 1 ? { k: 'num', v: uniq, a: false } : { k: 'multi', v: uniq, a: false };
  };
}

export function cmdString(m) {
  return m.cmd.tok.length ? m.cmd.tok.map((t) => t[1]).join('') : (m.cmd.text || '');
}

export function nameTags(m) {
  const t = [];
  const mm = /^(SA[123]|CA)\b/.exec(m.name);
  if (mm) t.push(mm[1]);
  if (/(^|[\s［\[])OD[\s　]/.test(m.name) || /^OD/.test(m.name)) t.push('OD');
  return t;
}

// type: num | set | text
// src: official (from the official cell) | derived (parsed from official text) | computed (calculated)
export const FIELDS = [
  { key: 'ch', label: 'キャラクター', short: 'キャラ', type: 'set', src: 'official', get: (m) => [m.ch] },
  { key: 'cat', label: '技分類', short: '分類', type: 'set', src: 'official', get: (m) => [m.cat] },
  { key: 'name', label: '技名', short: '技名', type: 'text', src: 'official', get: (m) => m.name },
  // Full command notation: directions, buttons and the written conditions such as （ジャンプ中に）.
  { key: 'cmd', label: 'コマンド', short: 'コマンド', type: 'text', src: 'official', get: (m) => cmdString(m) },
  { key: 'tag', label: '技名の区分表記（SA1～3・CA・OD）', short: '区分', type: 'set', src: 'derived', get: nameTags,
    options: ['SA1', 'SA2', 'SA3', 'CA', 'OD'] },
  { key: 'startup', label: '発生', short: '発生', type: 'num', src: 'official', raw: 'startup', get: (m) => m.f.startup },
  { key: 'active', label: '持続（公式表記）', short: '持続', type: 'text', src: 'official', raw: 'active', get: (m) => m.raw.active },
  { key: 'act_first', label: '持続開始F', short: '持続開始', type: 'num', src: 'derived', get: activeField('first') },
  { key: 'act_last', label: '持続終了F', short: '持続終了', type: 'num', src: 'derived', get: activeField('last') },
  { key: 'act_dur', label: '持続F数（攻撃判定のあるF数）', short: '持続F数', type: 'num', src: 'computed', get: activeField('dur') },
  { key: 'act_count', label: '持続区間の数', short: '区間数', type: 'num', src: 'derived', get: activeField('count') },
  { key: 'recovery', label: '硬直', short: '硬直', type: 'num', src: 'official', raw: 'recovery', get: (m) => m.f.recovery },
  { key: 'landing', label: '着地後硬直', short: '着地後', type: 'num', src: 'derived', get: (m) => m.f.landing },
  { key: 'total', label: '全体フレーム', short: '全体', type: 'num', src: 'mixed',
    get: (m) => (m.total ? { k: 'num', v: [m.total.v], a: m.total.a, src: m.total.src } : { k: 'none', v: [], a: false }) },
  { key: 'hit', label: 'ヒット硬直差', short: 'ヒット', type: 'num', src: 'official', raw: 'hit_advantage', get: (m) => m.f.hit },
  { key: 'guard', label: 'ガード硬直差', short: 'ガード', type: 'num', src: 'official', raw: 'guard_advantage', get: (m) => m.f.guard },
  { key: 'cancel', label: 'キャンセル', short: 'C', type: 'set', src: 'official', raw: 'cancel',
    get: (m) => {
      const t = [...m.cancel.t];
      if (m.cancel.a) t.push('※');
      if (!m.raw.cancel) t.push('（空欄）');
      return t;
    },
    options: ['C', 'SA', 'SA2', 'SA3', '※', '（空欄）'] },
  { key: 'damage', label: 'ダメージ', short: 'ダメ', type: 'num', src: 'official', raw: 'damage', get: (m) => m.f.damage },
  { key: 'combo_scaling', label: 'コンボ補正値（公式表記）', short: '補正', type: 'text', src: 'official', raw: 'combo_scaling', get: (m) => m.raw.combo_scaling },
  { key: 'sc_starter', label: '始動補正（%）', short: '始動補正', type: 'num', src: 'derived', get: scalingField('starter') },
  { key: 'sc_combo', label: 'コンボ補正（%）', short: 'コンボ補正', type: 'num', src: 'derived', get: scalingField('combo') },
  { key: 'sc_instant', label: '即時補正（%）', short: '即時補正', type: 'num', src: 'derived', get: scalingField('instant') },
  { key: 'sc_multiply', label: '乗算補正（%）', short: '乗算補正', type: 'num', src: 'derived', get: scalingField('multiply') },
  { key: 'dgh', label: 'Dゲージ増加（ヒット）', short: 'D増', type: 'num', src: 'official', raw: 'drive_gain_hit', get: (m) => m.f.dgh },
  { key: 'dlg', label: 'Dゲージ減少（ガード）', short: 'D減G', type: 'num', src: 'official', raw: 'drive_loss_guard', get: (m) => m.f.dlg },
  { key: 'dlp', label: 'Dゲージ減少（パニッシュカウンター）', short: 'D減PC', type: 'num', src: 'official', raw: 'drive_loss_punish', get: (m) => m.f.dlp },
  { key: 'sa', label: 'SAゲージ増加', short: 'SA増', type: 'num', src: 'official', raw: 'sa_gain', get: (m) => m.f.sa },
  { key: 'attr', label: '属性', short: '属性', type: 'set', src: 'official', raw: 'attribute',
    get: (m) => {
      const t = [...m.attr.t];
      if (m.attr.a) t.push('※');
      if (!m.raw.attribute) t.push('（空欄）');
      return t;
    },
    options: ['上', '中', '下', '投', '弾', '空弾', '※', '（空欄）'] },
  { key: 'inv_type', label: '無敵・アーマーの種類（備考から抽出）', short: '無敵', type: 'set', src: 'derived',
    get: (m) => {
      const t = [];
      for (const i of m.inv || []) for (const x of i.types) {
        const lab = i.cond ? `${x}（条件付き）` : x;
        if (!t.includes(lab)) t.push(lab);
      }
      return t;
    },
    options: ['完全', '投げ', '打撃', '飛び道具', '飛び道具（下半身）', '空中判定の打撃・空弾', '足元', '膝から上の打撃', 'アーマー'] },
  { key: 'inv_first', label: '無敵・アーマー開始F（備考から抽出）', short: '無敵開始', type: 'num', src: 'derived', get: invField('first') },
  { key: 'inv_last', label: '無敵・アーマー終了F（備考から抽出）', short: '無敵終了', type: 'num', src: 'derived', get: invField('last') },
  { key: 'notes', label: '備考', short: '備考', type: 'text', src: 'official', raw: 'notes', get: (m) => m.raw.notes },
  { key: 'any', label: 'すべての公式表記（全文）', short: '全文', type: 'text', src: 'official',
    get: (m) => [m.name, cmdString(m), ...Object.values(m.raw), ...(m.tips.active || [])].join('\n') },
];

export const FIELD = Object.fromEntries(FIELDS.map((f) => [f.key, f]));

// Columns that can appear in result tables (all fields except the full-text one)
export const COLUMN_KEYS = FIELDS.filter((f) => f.key !== 'any').map((f) => f.key);

export const DEFAULT_COLUMNS = ['ch', 'name', 'cmd', 'startup', 'active', 'recovery', 'total', 'hit', 'guard',
  'cancel', 'damage', 'combo_scaling', 'dgh', 'dlg', 'dlp', 'sa', 'attr', 'notes'];

export const CATEGORIES = ['通常技', '特殊技', '必殺技', 'スーパーアーツ', '通常投げ', '共通システム'];
