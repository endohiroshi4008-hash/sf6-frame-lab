// Page: データについて — source, symbols used on the site, what is missing, and load timings.
import { el, App, STATE, charName } from './common.js';
import { USAGE } from '../calc.js';

export function renderAbout(main) {
  const d = App.data;
  const acquired = d.characters.filter((c) => c.status === 'acquired');
  const unpublished = d.characters.filter((c) => c.status !== 'acquired');
  const missing = d.moves.filter((m) => m.act.unverified);
  const p = App.perf || {};
  const ms = (x) => (typeof x === 'number' ? `${Math.round(x)}ms` : '—');
  const sym = (cls, text) => el('span', { class: 'v ' + cls }, text);
  main.append(el('div', { class: 'prose' },
    el('h1', {}, 'データについて'),
    el('section', { class: 'box' },
      el('h2', {}, '出典と範囲'),
      el('p', {}, `出典：${d.source}。取得日 ${d.snapshot}（日本時間）。ゲームのバージョン（パッチ番号）は未確認です。`),
      el('p', {}, `収録：${acquired.length}キャラ・${d.moves.length.toLocaleString()}技（クラシック操作のみ。モダン操作は収録していません）。`,
        unpublished.length ? `${unpublished.map((c) => c.name).join('・')}は公式のフレームデータが未公開のため0技です。` : '')),
    el('section', { class: 'warn' },
      el('h2', {}, '権利について'),
      el('p', {}, 'フレームデータの著作権・利用条件はカプコンにあります。このサイトは非公式の検索ツールで、公式の画像は使っていません。'),
      el('p', {}, el('a', { href: d.terms_url, target: '_blank', rel: 'noopener noreferrer' }, 'カプコン「サイトのご利用について」'))),
    el('section', { class: 'box' },
      el('h2', {}, '表の記号と色'),
      el('table', { class: 'legendtbl' }, el('tbody', {},
        el('tr', {}, el('th', {}, sym('pos', '+4')), el('td', {}, '攻撃側が有利（ヒット・ガード硬直差）。公式表記「4」に＋を付けて表示しています')),
        el('tr', {}, el('th', {}, sym('neg', '-12')), el('td', {}, '攻撃側が不利。色だけでなく符号でも区別できます')),
        el('tr', {}, el('th', {}, sym('zero', '0')), el('td', {}, '五分')),
        ...['kd', 'blank', 'dash', 'none', 'unver', 'ann', 'multi'].map((k) => el('tr', {}, el('th', {}, sym(k, k === 'kd' ? 'D' : k === 'ann' ? '※-3' : k === 'multi' ? '15～19' : STATE[k].sym)), el('td', {}, STATE[k].text))),
        el('tr', {}, el('th', {}, el('span', { class: 'v' }, '27', el('span', { class: 'srcmark' }, '公'))), el('td', {}, '全体フレーム：公式の「全体」表記の値')),
        el('tr', {}, el('th', {}, el('span', { class: 'v' }, '41', el('span', { class: 'srcmark' }, '計'))), el('td', {}, '全体フレーム：持続終了F＋硬直で計算した値')),
        el('tr', {}, el('th', {}, el('span', { class: 'mm max' }, '最大'), ' ', el('span', { class: 'mm min' }, '最小')), el('td', {}, '比較ページで、比較中の技の中の最大値・最小値（性能の良し悪しではありません）'))))),
    el('section', { class: 'box' },
      el('h2', {}, '値の扱い'),
      el('ul', {},
        el('li', {}, '表のフレーム・ダメージ等は公式の表記どおりに表示し、検索・並べ替え・計算にはその表記から読み取った数値を使います。'),
        el('li', {}, '空欄・ー・D（ダウン）・0 は別のものとして扱い、空欄やD・ーを 0 とはみなしません。数値条件では、これらの値は「除外」や「以外」にしても一致しません。'),
        el('li', {}, '※付きの値は条件付き（備考参照）です。詳細条件で「※付きも含める」を選んだときだけ数値条件の対象になります。'),
        el('li', {}, '「15～19」のような範囲や「4※6」のような複数の値は、詳細条件で「いずれか／すべて／最小値／最大値」のどれで判定するかを選べます。初期設定では対象外です。'),
        el('li', {}, '並べ替えでは、値のない技（空欄・D など）は常に最後になります。範囲・複数の値は、小さい順なら最小値、大きい順なら最大値で並べます。'),
        el('li', {}, '持続F数は攻撃判定のあるフレームの数です。無敵・アーマーは備考の「1-20F 完全無敵」のような行だけを抽出しています。'),
        el('li', {}, '「ガード硬直時間」「ヒット硬直時間」（相手が動けないF数）は公式表にないため、検索も計算もしていません。「ガード硬直差」は攻撃側と防御側のどちらが何F早く動けるかの差です。'))),
    el('section', { class: 'box' },
      el('h2', {}, '確定反撃の「出し方」の判定'),
      el('p', {}, '公式のコマンド表記に書かれた条件（「ジャンプ中に」「ドライブパリィ中に」「〜中に」など）だけから判定しています。'),
      el('ul', {}, Object.entries(USAGE).map(([, t]) => el('li', {}, t)))),
    el('section', { class: 'box' },
      el('h2', {}, '取得できていない情報'),
      el('ul', {},
        el('li', {}, `持続の内訳が未取得の技：${missing.length}技（${[...new Set(missing.map((m) => m.ch))].map(charName).join('・')}）。持続区間・持続F数・全体フレーム（計算値）は「未取得」です。`),
        el('li', {}, 'アレックス・イングリッド・ヤスミン・アルジュンは読み上げ用テキストから取得したため、コマンドの矢印・ボタン表記がない技があります。'),
        el('li', {}, 'ダウン後の有利F・押し戻し・攻撃判定の大きさ・多段技の段ごとの硬直差は公式表にありません。'))),
    el('section', { class: 'box' },
      el('h2', {}, 'このブラウザでの表示速度'),
      el('table', { class: 'legendtbl' }, el('tbody', {},
        el('tr', {}, el('th', {}, 'データの読み込み'), el('td', {}, ms(p.fetched))),
        el('tr', {}, el('th', {}, '最初の画面の表示'), el('td', {}, ms(p.firstRender))),
        el('tr', {}, el('th', {}, '直近の検索の更新'), el('td', {}, ms(p.lastSearch))))))));
}
