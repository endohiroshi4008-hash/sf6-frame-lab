# データ差し替え手順

公式データが更新されたときの手順です。サイトのコードは触らず、`data/` の2ファイルだけを入れ替えます。

1. 新しい取得データを用意します（今回と同じ形式: `all_moves.json`, `characters.json`, `metadata.json`）。
   取得は公式サイトの負荷と利用条件に配慮し、アクセス制限（HTTP 429 など）が出たら止めてください。
2. 変換します。
   ```
   python3 -I tools/build_data.py <取得データのフォルダ> data
   ```
   `data/sf6.json` と `data/manifest.json` が上書きされます。
3. 照合します。
   ```
   python3 -I tools/verify_data.py <取得データのフォルダ> data > verification/verify_data.json
   ```
   先頭が `"result": "PASS"` であること、`official_cells_equal` が `official_cells_total` と同じことを確認します。
   FAIL のときは `failures` に原因の行が出ます。新しい表記（新しい記号や書き方）が増えた可能性が高いので、
   `tools/build_data.py` の該当関数（`num`, `recovery`, `invincibility`, `ICON` など）を直します。
4. テストを流します。
   ```
   npm test
   python3 -m unittest discover -s tests -p 'test_*.py'
   ```
   `tests/engine.test.js` の「既知の行」テスト（ケンのしゃがみ大K など）や件数のテストは、公式の数値が変わると失敗します。
   公式ページで新しい値を確かめてから、テストの期待値を更新してください。
5. `python3 -m http.server` でサイトを開き、キャラ別ページと詳細表示を数キャラ確かめます。
6. 新キャラが増えた場合、`characters.json` に入っていれば自動で表示されます。日本語名は `characters.json` の値を使います。

## 注意

- 行IDは表の順番なので、公式が技を追加・並べ替えると変わります。共有済みURLの比較対象がずれる可能性があります。
- モダン操作のデータは今回の対象外です。追加する場合は `docs/MAINTENANCE.md` を参照してください。
