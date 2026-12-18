# SF6 Frame Lab（ストリートファイター6 フレームデータ検索・分析サイト）

CAPCOM公式サイトのフレームデータ（クラシック操作、32キャラ・2,522技、2026-12-18取得）を、
キャラをまたいで条件検索・比較・計算するための静的サイトです。サーバー不要で、GitHub Pages にそのまま置けます。

> データの権利は株式会社カプコンにあります。一般公開の前に、カプコンの利用条件
> （https://www.capcom-games.com/ja-jp/site/ ）を必ずご自身で確認してください。詳しくは `docs/PUBLISH.md`。

## すぐ動かす

```
cd sf6-frame-lab
python3 -m http.server 8000
```

ブラウザで http://localhost:8000/ を開きます（`index.html` を直接ダブルクリックすると、ブラウザの制限でデータを読み込めません）。

## 画面

| 画面 | できること |
|---|---|
| 総合検索 | 全キャラ横断の複数条件検索（数値6演算子＋範囲内・範囲外、文字の完全/部分一致/除外、複数選択、AND/OR/NOT、グループ）、多段ソート、列の選択と並べ替え、グループ表示、条件例12種 |
| キャラ別 | 1キャラの全技表、分類・文字の絞り込み、分類ごとのグループ表示、ティファは「公式未公開」と表示 |
| 技の比較 | 複数キャラの技を横に並べ、各項目の最大・最小を強調、基準技との差を表示 |
| 反撃候補 | 相手の技のガード硬直差から、発生が間に合う技を一覧（「フレーム上の反撃候補」であり、確定とは表示しません） |
| フレーム計算 | 連携の隙間・割り込み、発生比較、持続重ね、起き攻め（ダウン有利は手入力）。式と前提を表示 |
| データについて | 出典、値の扱い、取得できていない情報 |

各技の行をクリックすると、公式表記そのまま・解析した値・備考・出典リンクを表示します。
検索条件・並び順・表示列はすべてURLに入るので、URLを送ればそのまま同じ結果を開けます。ブラウザの戻る・進むにも対応しています。

## フォルダ構成

```
index.html          入口
css/app.css         見た目（ライト/ダーク、PC/スマホ）
js/                 画面とロジック（UIとデータは分離）
  engine.js           検索・並べ替え・グループ化（3値論理）
  calc.js             反撃候補とフレーム計算
  fields.js           検索できる項目の定義
  state.js            URLとの相互変換
  app.js              画面切り替え（ハッシュURL）
  ui/                 各画面
data/sf6.json       サイトが読むデータ（tools/build_data.py で生成）
data/manifest.json  データの件数とハッシュ
tools/build_data.py 公式取得データ → data/sf6.json の変換
tools/verify_data.py 変換結果を公式表記と照合
tests/              自動テスト（JS: node:test + jsdom、Python: unittest）
verification/       今回の検証結果の記録
docs/               説明書一式
```

## 説明書

- `docs/DATA.md` データ構造の説明
- `docs/SPEC.md` 検索・比較・計算の仕様
- `docs/DATA_UPDATE.md` データ差し替え手順
- `docs/PUBLISH.md` GitHub Pages 公開手順（未実行）
- `docs/FEATURES.md` 実装済み機能・未実装機能と理由・データ不足による制約
- `docs/MAINTENANCE.md` 保守・拡張情報
- `docs/VERIFICATION.md` 検証報告書
- `docs/REDESIGN.md` UI・UX改修の報告書（前後の画面写真、確認した画面幅、既知の制約）

## テスト

```
npm install          # jsdom（テスト専用）を入れる
npm test             # JSのテスト 46件
python3 -m unittest discover -s tests -p 'test_*.py'   # Pythonのテスト 8件
python3 -I tools/verify_data.py <取得データのフォルダ> data   # 公式表記との照合
```
