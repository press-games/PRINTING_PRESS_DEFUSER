# PRINTING PRESS DEFUSER

深夜の印刷工場で、印刷機に仕掛けられた6個の爆弾を組版・DTP・印刷知識の4択クイズで解除するブラウザゲーム。

## 今すぐ遊ぶ
**https://press-games.github.io/PRINTING_PRESS_DEFUSER/** （GitHub Pages）

## 起動方法（ローカル）
1. このフォルダ一式をそのまま置く
2. `index.html` をブラウザ（PC：Chrome / Edge 推奨、スマホ：Safari / Chrome）で開く

サーバー・ネット接続不要（`file://` で動作）。

## 画面の向き
- 横長の画面（PC・横持ち）：960×540 レイアウト
- 縦長の画面（スマホ縦持ち）：540×960 レイアウト。印刷機と爆弾が上、問題と縦4段の回答ボタンが下
- 縦横比で自動判定し、端末を回すとその場で切り替わる
- ドット文字フォント DotGothic16 を Google Fonts から読み込む（オフライン時は端末のフォントで動作）

## 操作方法
| 操作 | 入力 |
|---|---|
| ゲーム開始・リトライ | START / RETRY ボタン、または Enter / Space |
| 回答 | 選択肢クリック／タップ、またはキー 1〜4（1=赤、2=青、3=黄、4=緑） |

## ルール
- 制限時間180秒、爆弾6個、爆弾1個につき4択1問
- 正解で解除し次の爆弾へ
- 誤答は1個につき2回まで。3回目の誤答で爆発→ゲームオーバー（誤答による秒数ペナルティなし）
- 時間切れで印刷機爆発→ゲームオーバー
- 6個すべて解除でクリア（SYSTEM SAFE）
- 爆弾1〜2：初級、3〜4：中級、5〜6：上級。1ゲーム内で問題重複なし、選択肢順はランダム

## ファイル構成
```
index.html                画面構成
style.css                 レイアウト・演出（横960x540／縦540x960、pixelated表示）
js/game.js                ゲームロジック（状態管理・タイマー・判定・演出）
js/questions.js           問題データ34問（初級10／中級14／上級10）
js/vendor/budoux-ja.js    日本語の文節区切り（BudouX v0.10.5、Apache License 2.0）
assets/                   ドット絵素材（制作キット同梱）
docs/requirements_summary.md  要件まとめ
docs/game_requirements.md     要件定義（原本）
docs/claude_code_prompt.md    実装指示（原本）
```

### 問題の追加
`js/questions.js` の配列に以下形式で追加する。`file://` で読めるようJSONではなくJSファイルにしている。
```js
{ id: "m15", difficulty: 2, category: "InDesign/DTP",
  question: "…", options: ["A", "B", "C", "D"], correctIndex: 0, explanation: "…" }
```

## 実装メモ
- 状態：`title / playing / clear / gameover`、爆弾ごとに `armed / defused / exploded` と誤答数
- 回答後は判定ロックで二重判定を防止。誤答した選択肢は無効化
- リトライ時はタイマー・誤答数・爆弾状態・問題履歴を初期化し、旧ゲームの遅延処理も無効化
- 残り30秒：警告灯高速点滅＋赤いビネット／残り10秒：タイマー点滅強調
- 画像はCSS背景で表示し、読込失敗時は単色で代替表示（進行は止まらない）
- 日本語は単語の途中で改行しない：[BudouX](https://github.com/google/budoux) で文節に分け、文節ごとに改行禁止の `<span class="ph">` で包み、境界にだけ `<wbr>` を入れる（`js/game.js` の `phrase()`、CSS は `word-break: keep-all`）。長すぎる文節は「・」でも区切る。問題を追加しても自動で適用される
- マウスカーソルはニッパー型（`assets/cursor_*.png`、48px、ホットスポット＝刃先）
  - 通常：`cursor_normal.png`／ボタン上：`cursor_hover.png`（刃を開いた形）
  - クリック中：`cursor_cut.png`（火花）。短いクリックでも最低250ms表示
  - 判定待ち・無効ボタン上：`cursor_wait.png`（砂時計）
  - 画像が読めない環境では標準カーソル（crosshair / pointer / wait）に戻る

## テスト結果（2026-12-16、Chrome ヘッドレス自動テスト：横画面 1280×720 と縦画面 390×844 の両方で 21/21 PASS）
| 項目 | 結果 |
|---|---|
| 問題数30以上・ID重複なし・データ形式 | PASS（34問） |
| 初期状態がタイトル、Enterで開始 | PASS |
| タイマー減少（3:00→2:59） | PASS |
| 難易度順 初級,初級,中級,中級,上級,上級／ゲーム内重複なし | PASS |
| 選択肢シャッフル後も正解が一致 | PASS |
| 誤答1回＋即時の連続入力がブロックされる | PASS |
| 誤答済みボタンの再押下は無効 | PASS |
| クリック正解で解除、ダブルクリックでも1回のみ判定、次の爆弾へ | PASS |
| 3回目の誤答で爆発→GAME OVER | PASS |
| リトライで全状態初期化 | PASS |
| 6個解除でクリア（DEFUSED 6/6） | PASS |
| 残り30秒警告・残り10秒強調 | PASS |
| 時間切れでGAME OVER | PASS |
| 画像を全て読込失敗させても進行可能 | PASS |
| JSエラーなし | PASS |
