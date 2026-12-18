# 保守・拡張情報

## 構成の考え方

- ビルド工程なし。ブラウザが ES モジュールをそのまま読みます。外部ライブラリもCDNも使っていません。
- ロジック（`js/engine.js`, `js/calc.js`, `js/state.js`, `js/fields.js`）はDOMに触れず、Node でそのままテストできます。
- 画面（`js/ui/*.js`）は `el()` で要素を組み立てるだけの素朴な作りです。

## よくある拡張

### 検索項目を増やす
`js/fields.js` の `FIELDS` に1行足します。`type` は `num`（値オブジェクトを返す）・`text`（文字列）・`set`（文字列の配列）。
`get(m)` で技レコードから値を取り出します。既定で表示する列は `DEFAULT_COLUMNS`。
新しいデータが必要なら、先に `tools/build_data.py` で技レコードに足し、`verify_data.py` に照合を加えます。

### 条件例を増やす
`js/ui/search.js` の `EXAMPLES`。

### モダン操作を追加する
1. 取得データにモダンの行を含め、`build_data.py` で技レコードに `mode`（`classic`/`modern`）を足す（ID は既に `:classic:` を含む形）。
2. `fields.js` に `mode` 項目を追加し、ヘッダーに切り替えを付ける。
3. 同じ技のクラシック/モダン対応付けは公式に共通IDがないため、名前だけで結び付けないこと。

### 計算を増やす
`js/calc.js` に純粋な関数を足し、`tests/calc.test.js` にテスト、`js/ui/calc-page.js` に画面を足します。
前提（何フレーム目を基準にするか等）は画面とドキュメントの両方に書いてください。

## 注意点

- 3値論理（不明を「偽」にしない）を崩すと、NOT や ≠ で空欄の技が混ざります。`tests/engine.test.js` の
  「missing data never matches」が検出します。
- 仮想スクロールは行の高さを実測して補正しています。行に折り返しを入れる場合は `js/ui/table.js` を確認してください。
- URL の状態は JSON を base64url にしたものです。項目キーを改名すると古い共有URLの条件が無効になります。
- 比較の選択は `sessionStorage`、テーマは `localStorage`（`sf6lab.theme`）に保存します。

## テストの構成

| ファイル | 内容 |
|---|---|
| `tests/engine.test.js` | 3値論理、演算子と境界、欠損、※、範囲/複数値、公式文字列からの再集計との一致、並べ替え、既知の行 |
| `tests/calc.test.js` | 反撃候補、連携の隙間と割り込み、持続重ね、起き攻め、URLの往復 |
| `tests/ui.test.js` | jsdom 上で実際の画面を動かす結合テスト（条件編集、NOT/OR、URL復元と戻る/進む、並べ替え、グループ、詳細、各ページ） |
| `tests/test_build_data.py` | 変換関数の単体テスト（硬直、補正値、無敵抽出、コマンド） |
| `tools/verify_data.py` | 生成データ全体を公式表記と照合 |
