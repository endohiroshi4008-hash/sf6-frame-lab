# 保守・拡張情報

## 構成の考え方

- ビルド工程なし。ブラウザが ES モジュールをそのまま読みます。外部ライブラリもCDNも使っていません。
- `js/data.js` はデータの索引・技のまとめ方・検索・確反の計算で、DOM に触れません。`tests/data.test.js` で確認します。
- `js/app.js` は画面です。ハッシュURL（`#/`、`#/move/技ID`、`#/vs`、`#/pins`、`#/settings`）で画面を切り替え、
  HTML文字列を組み立てて描きます。文字はすべて `esc()` を通します。
- 保存先は `localStorage`（`sf6v3.me` `sf6v3.vs` `sf6v3.side` `sf6v3.pins` `sf6v3.fields` `sf6v3.theme`）。

## よくある拡張

### 大きく出せる数字を増やす
`js/data.js` の `FIELDS` に1行足し、`fieldValue()` に取り出し方を書きます。フレームの数値なら `js/app.js` の
`FRAME_FIELDS` にも足すと単位「F」が付きます。

### 検索の書き方を増やす
`js/data.js` の `parseQuery()`。足したら `tests/data.test.js` の検索のテストにも例を足してください。

### 確反の対象を変える
`fromNeutral()`（普通に出せる技かどうか）と `punishers()`（並び順）。前提を変えたら `docs/SPEC.md` と画面の文言も直してください。

### データを差し替える
`docs/DATA_UPDATE.md` の手順で `data/sf6.json` を作り直し、`npm test` で全キャラのボタン配置がそろうことを確認します。
新キャラの技名が「立ち中P」のような形でない場合は、`groupOf()` の `NORMAL_RE` を確認してください。

## 画面の確認

`tools/viewport.html?w=360,390&h=800` を開くと、指定した幅の枠を並べて表示できます（`path=../index.html%23/vs` で開く画面を指定）。
同じブラウザの枠どうしは保存内容を共有します。

## テストの構成

| ファイル | 内容 |
|---|---|
| `tests/data.test.js` | 技のまとめ方、ボタン配置、検索の書き方、確反・目押し・相手対策の計算、表示に undefined/null/NaN が出ないこと |
| `tests/test_build_data.py` | 変換関数の単体テスト（硬直、補正値、無敵抽出、コマンド） |
| `tools/verify_data.py` | 生成データ全体を公式表記と照合 |

## 更新を公開するとき（キャッシュ対策）

GitHub Pages はファイルを約10分ブラウザに残させます。新しい `index.html` と古い `js/app.js` が混ざると、
画面が「データを読み込んでいます…」のまま止まります。そのため、読み込むファイルにはすべて `?v=…` を付けています。
画面・データを変えて公開するときは、次の5か所の `v=` を同じ新しい値に変えてください。

- `index.html` の `css/app.css?v=` `js/data.js?v=` `data/sf6.json?v=` `js/app.js?v=`
- `js/app.js` の `import … from './data.js?v=…'` と `fetch('data/sf6.json?v=…')`

20秒たっても読み込めないときは、画面に「読み込み直す」ボタンを出します（`index.html` の小さなスクリプト）。
