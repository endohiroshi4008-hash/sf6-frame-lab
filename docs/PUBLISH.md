# GitHub Pages 公開手順（まだ実行していません）

リポジトリの作成・プッシュ・公開は、ご本人の確認後に行う前提で、手順だけを書いています。

## 0. 公開前に確認すること

- フレームデータの権利は株式会社カプコンにあります。カプコンの利用条件
  https://www.capcom-games.com/ja-jp/site/ を読み、データを再掲するサイトを公開してよいか、ご自身で判断してください。
- サイトの「データについて」ページとフッターに出典とリンクを表示しています。
- 迷う場合は、リポジトリを非公開のまま手元（`python3 -m http.server`）だけで使う方法もあります。
  なお GitHub Pages は無料プランでは公開リポジトリが必要です。

## 1. リポジトリを作る

リポジトリ名は「sf6-frame-lab」の想定です（ご依頼の表記は「sf6-frame- lab」でしたが、名前に空白は使えません）。

GitHub の画面で New repository → 名前 `sf6-frame-lab` → 作成。

## 2. ファイルを入れる

ZIP を展開したフォルダで:

```
cd sf6-frame-lab
git init
git add .
git commit -m "SF6 Frame Lab first version"
git branch -M main
git remote add origin https://github.com/<ユーザー名>/sf6-frame-lab.git
git push -u origin main
```

`node_modules/` は入れません（`.gitignore` に記載済み）。

## 3. Pages を有効にする

リポジトリの Settings → Pages → Source を「Deploy from a branch」、Branch を `main` / `/ (root)` にして Save。
数分後に `https://<ユーザー名>.github.io/sf6-frame-lab/` で開けます。

すべて相対パスで書いてあるので、サブフォルダ配下でもそのまま動きます。URLの状態は `#` 以降に入るため、
GitHub Pages の 404 対策は不要です。

## 4. 公開後の確認

- トップ・キャラ別・詳細表示が開くこと
- 条件例を押してURLをコピーし、別のブラウザで同じ結果になること
- スマホで表が横スクロールでき、技名の列が固定されること

## 5. 更新

データを差し替えたら（`DATA_UPDATE.md`）、`git add data && git commit && git push` で反映されます。
