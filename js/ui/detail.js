// Move detail dialog: every official string, the parsed values, notes, popups and the source.
import { FIELDS, KIND_LABELS } from '../fields.js';
import { el, clear, charName, renderCommand, officialLink, Selection, SRC_LABEL, App } from './common.js';

let dlg;

function valText(v) {
  if (!v) return '';
  if (Array.isArray(v)) return v.join('・') || '（なし）';
  if (typeof v === 'string') return v;
  const kind = KIND_LABELS[v.k] || v.k;
  const nums = v.v && v.v.length ? ` ${v.v.join(v.k === 'range' ? '～' : ', ')}` : '';
  return kind + nums + (v.a ? '（※付き）' : '') + (v.src ? `（${v.src === 'official' ? '公式' : '計算値'}）` : '');
}

export function openDetail(id) {
  const m = App.byId[id];
  if (!m) return;
  if (!dlg) {
    dlg = el('dialog', { class: 'detail', 'aria-label': '技の詳細' });
    document.body.append(dlg);
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  }
  clear(dlg);
  const ch = App.charById[m.ch];
  const officialRows = Object.entries(App.data.columns).map(([k, label]) => {
    const raw = k === 'move' ? m.name : m.raw[k];
    return el('tr', {}, el('th', {}, label), el('td', { class: 'pre' }, raw === '' ? el('span', { class: 'blank-note' }, '（空欄）') : raw));
  });
  const parsed = FIELDS.filter((f) => f.src !== 'official' || f.type === 'num').filter((f) => f.key !== 'any').map((f) =>
    el('tr', {}, el('th', {}, f.label, el('small', {}, ` ${SRC_LABEL[f.src]}`)), el('td', {}, valText(f.get(m)))));
  const selBtn = el('button', { type: 'button' }, Selection.has(m.id) ? '比較から外す' : '比較に追加');
  selBtn.addEventListener('click', () => { Selection.toggle(m.id); selBtn.textContent = Selection.has(m.id) ? '比較から外す' : '比較に追加'; });
  const warn = [];
  if (m.act.unverified) warn.push('持続欄に詳細ポップアップがありますが、その内容は取得できていません。持続区間・持続F数・全体フレーム（計算値）は不明として扱っています。');
  if (m.fmt === 'accessibility_text_v1') warn.push('このキャラは読み上げ用テキストから取得したデータです。コマンドの方向・ボタン画像、改行位置、全角スペースは取得できていません。');
  dlg.append(
    el('header', {},
      el('div', {},
        el('div', { class: 'dk' }, `${charName(m.ch)} ・ ${m.cat}`),
        el('h2', {}, m.name),
        el('div', {}, renderCommand(m), m.cmd.tok.length ? el('small', { class: 'cmdraw' }, `公式の文字表記：${m.cmd.text || '（なし）'}`) : null)),
      el('button', { type: 'button', class: 'close', 'aria-label': '閉じる', onclick: () => dlg.close() }, '×')),
    warn.length ? el('div', { class: 'warnbox' }, warn.map((w) => el('p', {}, w))) : null,
    el('section', {}, el('h3', {}, '公式表記（原文）'), el('table', { class: 'kv' }, officialRows)),
    m.tips.active && m.tips.active.length ? el('section', {}, el('h3', {}, '持続の詳細（公式ポップアップ）'), el('p', { class: 'pre' }, m.tips.active.join('\n'))) : null,
    m.notes.length ? el('section', {}, el('h3', {}, '備考の項目'), el('ul', {}, m.notes.map((n) => el('li', { class: 'pre' }, n || '（空の項目）')))) : null,
    m.inv.length ? el('section', {}, el('h3', {}, '無敵・アーマー（備考から抽出）'),
      el('ul', {}, m.inv.map((i) => el('li', {}, `${i.iv.map((x) => x[0] === x[1] ? `${x[0]}F` : `${x[0]}-${x[1]}F`).join(', ')}：${i.types.join('・')}${i.cond ? `（条件：${i.cond}）` : ''} ← 「${i.text}」`)))) : null,
    el('section', {}, el('h3', {}, '検索・計算に使う値'), el('table', { class: 'kv' }, parsed),
      m.total && m.total.src === 'computed' ? el('p', { class: 'note' }, `全体フレーム（計算値）= ${m.total.formula}。公式の記載ではありません。`) : null),
    el('footer', {},
      el('span', {}, `出典：`, officialLink(m), `（公式表の${m.row}行目・取得 ${App.data.snapshot}）`,
        ch && ch.captured_at ? el('small', {}, ` 取得時刻 ${ch.captured_at}`) : null),
      selBtn),
  );
  dlg.showModal();
}
