# CLAUDE.md

React ベースの webview UI を持つ CSV エディタの VSCode 拡張機能。拡張機能側（`src/`）と webview 側（`webview-ui/`）に分かれ、postMessage で通信する。

## 開発原則

- 必ず日本語で回答してください。
- ユーザーからの指示や仕様に疑問などがあれば作業を中断し、質問すること。
- 実装は t-wada 推奨の TDD、リファクタリングは Martin Fowler の進め方に従ってください（構造の変更と振る舞いの変更は分ける）。
- 実装完了時に必ずルートと`webview-ui`の両方で「pnpm run check-types」と「pnpm run lint」を実行し、エラーや警告がない状態としてください。
- webview-ui/srcに対してUI、フロントエンド、またはReact開発を行う前に、必ずstorybook MCPサーバーを呼び出して追加の指示を取得してください。
  - 定義は `webview-ui/.mcp.json` にあり、`webview-ui` で起動したセッションから、Storybook の起動中（`pnpm run storybook`、ポート 6006）だけ使える。使えない場合は `/storybook-dev` の規約に従う。
- **全作業内で同様のミスの指摘が複数回（2回以上）発生した場合は、必ずこのCLAUDE.mdに再発防止策を追記してください**（適切なセクションに「何を・なぜ・どう防ぐか」を簡潔に記載）。

### 再発防止策

- **改行コードを変えない**: Windows 上でスクリプト置換するとファイルが CRLF 化し、全行差分・マージ時の全体衝突が複数回発生した。既存ファイルの LF/CRLF を維持し、コミット前に `git diff --stat` で行数が不自然に多くないか確認する。
- **Storybook テストも必ず実行する**: play function を未実行のまま PR にして CI（実ブラウザ）で失敗した。jsdom の vitest が通っても実ブラウザでは挙動が異なるため、`cd webview-ui && pnpm exec vitest --project storybook --run` を完了条件に含める（初回は `pnpm exec playwright install chromium`）。
- **VSCode 側テストは webview をビルドしてから実行する**: `pnpm run build:webview` 前の `pnpm test` は実 webview を読み込まず検証が不十分になる。ハング対策に時間制限を付ける（例: `timeout 400 pnpm test`）。
- **vitest にも必ず時間制限を付ける**: `pnpm exec vitest --project unit --run` がハングして CPU を使い続け、バックグラウンドに数十分〜数日残ることが複数回あった（終わらないため結果も得られない）。vitest も `timeout 600 pnpm exec vitest --project unit --run`（storybook は `timeout 900`）で実行し、時間切れになったら1ファイルずつ実行してハングするテストを特定して直す。バックグラウンドで起動したテストは、終わったことを確認してから次に進む。
- **テストを実装より先に書き、全テストファイルでレッドを確認する**: サブエージェントが `.feature` のステップ定義だけレッドを確認し、単体テスト・プロパティテスト・Story を実装後に書いたことが複数回あった（テストが実装をなぞるだけになり、仕様の検証にならない）。委譲時に「各テストファイルについてレッドの出力を報告に含める」ことを完了条件にし、メインはレビューで確認する。実装後に足すテストは、実装を一時的に壊して失敗することを確かめ、その旨を報告する。

## 開発手順

アプリ開発は `/dev-flow` の標準フロー（要求明確化 → プラン → 実装 → プロパティテスト → 最終チェック）に従って進めてください。

テスト・Story は対象コードと同じディレクトリに配置（コロケーション）。共通ヘルパーは `webview-ui/src/test-utils/`。

## Gherkin による仕様駆動テスト

受け入れ条件・振る舞いの仕様は日本語の Gherkin（`.feature`）で書き、実行可能なテストにする。

### 進め方

- 受け入れ条件は Gherkin のシナリオとして書く。
- プランには作成・変更する `.feature` を一覧にする（`/plan`）。
- 実装は「`.feature` 作成 → ステップ定義（レッド）→ 実装（グリーン）→ リファクタリング」の順に進める（`/implement`）。

### 配置とファイル名

- **webview**: `Foo.feature` と `Foo.feature.spec.ts(x)` を同じディレクトリに置く。ステップ定義は `@amiceli/vitest-cucumber` の `loadFeature` / `describeFeature` で書く。unit プロジェクト（`pnpm run test:unit`）で実行される。参照例: `webview-ui/src/utilities/csvFormat.feature` / `csvFormat.feature.spec.ts`
- **拡張機能**: `src/test/foo.feature` と `src/test/foo.test.ts` を対にし、`機能:` 名 = `suite("…")`、シナリオ名（シナリオアウトライン含む）= `test("…")` を完全一致させる。
  - `.feature` は mocha では実行されない。`scripts/check-feature-sync.mjs` が名前の整合を検査する（`pnpm run lint` に組み込み済み。不足・余剰・不一致で失敗）。
  - `.feature` の無い既存 `.test.ts` は検査対象外。
  - 名前は文字列リテラルで書く（`${}` 入りテンプレートや変数は拾われない）。
  - スクリプトを変更したら `pnpm run test:scripts` を実行する。

### 使い分け

- 振る舞い・結合寄りの仕様は Gherkin で書く。
- 純粋関数の細かい分岐は従来の vitest、画面単体は Storybook の play function、性質はプロパティテスト（fast-check）で書く。
- 既存テストは Gherkin に書き換えない。

### 日本語キーワードと API

| キーワード | vitest-cucumber の API |
|------------|------------------------|
| 背景 | `Background` |
| シナリオ | `Scenario` |
| シナリオアウトライン（例） | `ScenarioOutline` |
| 前提 / もし / ならば / かつ | `Given` / `When` / `Then` / `And` |

`機能:` は `describeFeature` が受け取る Feature に対応する。

ステップ文字列はキーワードを除いた本文で `.feature` と完全一致させる。

### 注意点

1. `# language: ja` ヘッダーだけでは言語は切り替わらない。`webview-ui/src/test-utils/setup.ts` の `setVitestCucumberConfiguration({ language: "ja", ... })` が効いている（設定は全置換のため、変更時は `language` を残す）。外れると `MissingExamplesError` などの分かりにくいエラーになる。`.feature` 先頭には慣習として `# language: ja` を書く。
2. 未実装のシナリオ/ステップはスイート失敗（`ScenarioNotCalledError` / `Missing steps in Scenario` / `StepAbleUnknowStepError` 等、テスト数0）になる。これをレッドとして使う。
3. シナリオアウトラインのステップは `<列名>` のまま書き、値は第2引数 `vars` から文字列で受け取る（`any` なので `String()` / `Number()` で変換し、lint の no-unsafe-* を避ける）。
4. `.feature` 中の `\n` などはライブラリが解釈しない（バックスラッシュ文字のまま）。TS 側のステップ文字列では `\\n` と書き、必要な変換は自前で行う。BOM などの不可視文字は `.feature` に直接書かず文言で表す。
5. import/order: `@amiceli/vitest-cucumber` の import は `react` などより前に置く（lint で確認）。
6. **ステップをまたいで `vi.fn` の呼び出しを検証しない（記録が消える）**: vitest-cucumber は各ステップを別のテスト（`test.for`）として実行し、vitest 5 は既定で `clearMocks: true`（`vitest.config.ts` で未設定）のためテストごとに `vi.clearAllMocks()` が走る。あるステップで呼んだ `vi.fn` の記録は次のステップでは空になり、`not.toHaveBeenCalled()` は常に通り、`toHaveBeenCalled*` は常に落ちる（指摘が複数回あった）。操作と検証が別のステップになるときは、カウンタや `vi.hoisted` の配列など自前の記録で数える（参照例: `App.incrementalSync.feature.spec.tsx` の `recorder`、`LargeTableClipboard.feature.spec.tsx` の `clipboardCalls`）。同じ理由で RTL は自動 cleanup の無い `@testing-library/react/pure` を使い、`AfterEachScenario` で `cleanup()` する。

## パッケージ管理とコマンド

パッケージ管理は pnpm（workspace: ルートと `webview-ui`）です。`npm` / `npx` は使わず、`pnpm` / `pnpm exec` を使います。pnpm は未宣言のパッケージを解決できないため、依存は import する側の `package.json` に追加してください。

コマンドは各 `package.json` の scripts を参照。拡張機能側のテストを絞り込むときは `pnpm exec vscode-test --grep "test name"`（事前に `pnpm run compile-tests`、`pnpm run compile`、`pnpm run build:webview`）。

## 共通モジュール `src/shared/`

拡張機能と webview の両方から使う純粋ロジックの置き場。

- **npm パッケージを一切 import しない**（ルートに実行時依存はなく、`src/` から `webview-ui/node_modules` は解決できない）。標準 JS/TS のみで書く。環境はルートの `lib: ES2022`（DOM なし）と webview の `isolatedModules`（型の re-export は `export type`）の両方で通ること。
- **参照方法**: 拡張機能側は**相対 import**（`../shared/csv/xxx`）。ルートの `tsc -p . --outDir out`（`compile-tests`）はパスエイリアスを書き換えないため、`@shared` は webview 専用（vite / tsconfig のエイリアス）。
- **テスト**: `*.spec.ts` / `*.feature.spec.ts` / `.feature` は同じディレクトリに置き、webview の vitest unit プロジェクト（`webview-ui` で `pnpm exec vitest --project unit --run shared/`）で実行・型検査（`tsconfig.test.json`）される。spec はルートの tsconfig / eslint の対象外（本体は対象）。spec が使う npm パッケージ（`fast-check` と `@amiceli/vitest-cucumber` 以外を使うときは `webview-ui/vite.config.ts` の alias と `webview-ui/tsconfig.json` の paths に追加する）。`.feature` の `loadFeature` は `./xxx.feature` の相対パスで書く。
- **spec の注意**: `src/shared` 配下の spec からは `vitest` を import できない（解決されず型検査が失敗する）ので、`describe` / `it` / `expect` はグローバルを使う。shared の spec はどの eslint の対象にも入らない（lint されない）ので、import 順や型安全は自分で確認する。

## 通信アーキテクチャ

メッセージパッシングは`src/message/`内の型付きインターフェースを使用します:
- `messageTypeToWebview.ts`: 拡張機能 → Webview メッセージ (init, update（全文＋epoch）, updateTheme)
- `messageTypeToExtension.ts`: Webview → 拡張機能 メッセージ (init, applyOps, reload, save)
- データフロー: VSCode Document ↔ Extension ↔ Webview
  - 拡張機能 → Webview は全文（init / 外部変更 / resync）。送るたびに epoch を +1 する
  - Webview → 拡張機能は編集差分（`applyOps { epoch, ops: RowOp[] }`、最初の 1 件はすぐ送り、続く編集は 300ms デバウンスでまとめて送る）。拡張機能は該当行の範囲だけを `WorkspaceEdit` で置き換える
  - 適用失敗・適用後の行構造の不一致では、拡張機能が全文を送り直す（処理中に外部変更で全文を送信済みなら送らない）。epoch 不一致では編集を破棄するだけで送り直さない（epoch を進めたときに送信済み。送り直すと、その後に始めた編集まで消える）
  - webview は全文を受け取ると作り直す。保留中の操作は古い epoch のまま送り、拡張機能に破棄を知らせて次の保存で警告させる
  - `save` は payload を持たない。webview は保留中の操作を送ってから `save` を送る
  - エコー抑止は自分で適用した編集後の `document.version` で行う

### ショートカットの二重実行

VSCode は webview で押されたキーを、`preventDefault` に関係なく自分のショートカットとしても実行する。標準の割り当てと重なるキーを webview で処理するときは、`package.json` の `keybindings` で何もしないコマンド `csv-editor.handledByTable` に置き換える（通常モードの Undo / Redo、全選択、Ctrl+Shift+D など）。jsdom・Storybook では再現しないため、実際の VSCode で確認する。

## 形式モデル `formal/`

同期・元に戻す・大容量モードの保存と読み直し・行や列の付け替えには、Quint / Alloy のモデルがある（一覧と実行方法は `formal/README.md`）。対応するコードの順番や条件を変えるときは、モデルも合わせて変え、GitHub Actions の `Formal models` で確かめる。

## 大容量モード（Large File Mode）

通常モードとは別のカスタムエディタで、ファイル全体を読み込まず表示範囲の行だけを読む。片方を変更するときは、もう片方への影響も確認する。

- **振り分け**: `src/large/openRouting.ts`。10MB 以上は開く前にモードを確認し、50MB 以上は通常モードで開けない（VSCode の文書同期の上限）。webview は `AppRouter.tsx` が最初に届いたメッセージでモードを決め、以後は切り替えない。
- **拡張機能側**: `src/large/`（検索・ソート・フィルタは worker。esbuild の別エントリ `largeCsvWorker`）。純粋ロジックは `src/shared/large/`。
- **webview 側**: `webview-ui/src/large/`。
- **メッセージ**: `src/message/largeMessages.ts`（`large/*`）。
- **編集の送り方**: `setRow` は行全体と、書き換える列 `cols` を送る。webview の持つ行は古いことがあるので、拡張機能は今の行の `cols` の列だけを置き換える。「下に挿入」は `afterHandle` で送る（絞り込み中は表示の次の行がファイルの上でも次とは限らない）。
- **検索・フィルタの規則**は通常モード（`tableSearch.ts` の既定と TanStack Table の `includesString`）に合わせてある（`src/shared/large/query.ts`）。通常モード側の規則を変えたら、こちらも揃える。
- **ソートの規則**は `src/shared/sort/cellSort.ts` の 1 か所にあり、両モードで共通。
- **提供しない機能**は `src/large/largeRestrictions.ts` に列挙する（webview に表示される）。
