# SF6 Frame Lab（ストリートファイター6 フレームデータ）

見たい技を1つ選ぶと、その技の数字と「確反があるか」だけを出すツールです。
CAPCOM公式サイトのフレームデータ（クラシック操作、32キャラ・2,522技、2026-12-18取得）を使います。
サーバー不要の静的サイトで、GitHub Pages にそのまま置けます。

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
| 技 | 上の「自分」「相手」を押して、どちらの技を見るか切り替え。通常技は立ち・しゃがみ・ジャンプ×6ボタンの配置から1タップ、必殺技・特殊技・SA・投げは名前のボタン、または「中足」「2MK」「236P」「昇龍」などで検索 |
| 技の数字 | 発生・ガード時・ヒット時を大きく表示（出す数字は設定で変更可）。弱・中・強・OD などの種類はボタンで切り替え。ガード不利なら「間に合う反撃技」をその場で表示 |
| 相手対策 | 相手キャラの「確反がある技」「ガードしても相手有利な技」「速い技」だけをまとめて表示 |
| ピン | 気になる技を並べておく。キャラをまたいで比べられる |
| 表示設定 | 大きく出す数字（1〜6個）、ダーク/ライト、データについて |

自分・相手のキャラ、ピン、表示設定はブラウザに保存されます。技の画面のURL（`#/move/技ID`）を送れば同じ技を開けます。

## フォルダ構成

```
index.html          入口
css/app.css         見た目（スマホ優先、ダーク/ライト）
js/data.js          データの索引・技のまとめ方・検索・確反の計算（DOMに触れない）
js/app.js           画面（技・相手対策・ピン・表示設定）
data/sf6.json       サイトが読むデータ（tools/build_data.py で生成）
data/manifest.json  データの件数とハッシュ
tools/build_data.py 公式取得データ → data/sf6.json の変換
tools/verify_data.py 変換結果を公式表記と照合
tools/viewport.html スマホ幅を並べて確認するための補助ページ
tests/              自動テスト（JS: node:test、Python: unittest）
verification/       データ照合の記録
docs/               説明書一式
```

## 説明書

- `docs/REBUILD.md` 今回の作り直しの説明（考え方・前の版との違い・確認した画面）
- `docs/SPEC.md` 技のまとめ方・検索・確反の計算の仕様
- `docs/FEATURES.md` できること・できないこととその理由
- `docs/DATA.md` データ構造の説明
- `docs/DATA_UPDATE.md` データ差し替え手順
- `docs/PUBLISH.md` GitHub Pages 公開手順
- `docs/MAINTENANCE.md` 保守・拡張情報
- `docs/VERIFICATION.md` 検証報告書

## テスト

```
npm test                                               # JSのテスト（追加のインストール不要）
python3 -m unittest discover -s tests -p 'test_*.py'   # Pythonのテスト
python3 -I tools/verify_data.py <取得データのフォルダ> data   # 公式表記との照合
```
