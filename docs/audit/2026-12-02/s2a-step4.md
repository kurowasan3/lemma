# S2a（立方体）工程4 の記録：配信の整合（sw.js の FILES・版）

- 基準：main `c556c72`（PR #19 / v0.42.0 のマージ後）から枝 `feat/s2a-step4`。アプリのファイルは変えていないので版は 0.42.0 のまま
- 計画：S2a 実装計画 v3 §15.1 工程4

## 1. 変えたもの

- `tools/build_dist.py` の `check()` に2つの検査を足した。
  - dist の `js/` の下のすべての `.js`（`js/solid/` も含む）が `sw.js` の `FILES` にあること。動的に読み込むファイルを入れ忘れると、オフラインで `#solid` が開けなくなるため。
  - 版が揃っていること（`version_problems`）。対象は、`js/app.js` の `VERSION`・`app.js` 以外の全 `.js` の `FILE_VERSION`・`css/style.css` の `--lemma-version`・`sw.js` の `VERSION`（`lemma-v…`）。
- `tests/data_tools_test.py` に異常系を足した。
  - FILES に無い `js/solid/extra.js` を見つける。
  - 版の違う `js/solid/geom.js` を見つける。
  - `--lemma-version` の違いを見つける。
  - 戻せば問題なしになる。

## 2. 確認〔実験〕

- 今のリポジトリ：`js/` の .js は 22 個（`js/solid/` の 5 個を含む）。`app.js` 以外の 21 個に `FILE_VERSION` があり、すべて 0.42.0。`--lemma-version`・`sw.js` も 0.42.0。build_dist の検査は問題 0（351 ファイル）。
- `tests/data_tools_test.py`：38 件合格。
- `node tests/run.mjs`（e2e なし）：36 段すべて通過。
