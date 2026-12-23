---
description: "開発フロー[3] 作業ブランチを作成し実装を開始。実装はサブエージェントへ委譲しメインはレビュー、TDDで多層テストを作成、作業毎にコミットする"
user-invocable: true
argument-hint: "実装対象（.tmp/plans/<feature>.md のプラン名）"
---

# 実装作業（フロー Phase 3）

承認済みプラン（`.tmp/plans/<feature>.md`）に従って実装を進める。
**メインエージェントは実装を直接書かず、サブエージェントへ委譲し、レビューと全体管理に徹する。**

## 手順

1. 作業用ブランチ `<type>/<feature>` を作成する（例: `feat/csv-export`, `fix/column-resize`）。
2. プランのステップ単位でサブエージェントに委譲する。次を必ず伝える:
   - プランのパスと該当ステップ
   - TDD で進め、`.feature` がある場合は「`.feature` 作成 → ステップ定義（レッド）→ 実装（グリーン）→ リファクタリング」の順にすること
   - 下表のうち該当するテストを作成すること
   - 完了条件: テストがグリーン、lint / 型 / format がクリーン、**各テストファイルのレッドの出力を報告に含める**
3. 成果物は必ずメインがレビューし、不備は差し戻す。受け入れ条件との整合、テスト先行の証跡（レッドの出力）、テストの網羅性を見る。
4. 1ステップが完了し、関連テスト・lint・型・format が通るたびにコミットする。メッセージは日本語で、何を・なぜを簡潔に書く。

UI を変更する場合は `/storybook-dev` に従う。すべてのステップが終わったら `/property-test` へ進む。

## テストの種別と配置

対象コードと同じディレクトリに置く（コロケーション）。Story / テストの共通ヘルパーは `webview-ui/src/test-utils/`。

| 種別 | 対象 | 配置 | 実行 |
|------|------|------|------|
| Gherkin（仕様） | 振る舞い・結合寄りの仕様 | webview: `<Name>.feature` + `<Name>.feature.spec.ts(x)` / 拡張機能: `src/test/<name>.feature` + `<name>.test.ts` | `pnpm run test:unit` / `pnpm test`（整合検査は `pnpm run lint`） |
| vitest 単体テスト | hooks / stores / utilities / 純ロジック | `<Name>.spec.ts(x)` | `pnpm run test:unit` |
| Storybook カタログ | コンポーネントの各バリエーション・テーマ | `<Name>.stories.tsx` | Storybook |
| play function（画面単体） | 各コンポーネントのインタラクション | 上記 Story の `play` | `pnpm run test:story` |
| 機能の結合テスト | 複数コンポーネントの連携 | `webview-ui/src/App.<Feature>.stories.tsx` の `play` / `<Name>Integration.spec.tsx` | `pnpm run test:story` / `test:unit` |

テストの実行には時間制限を付ける（CLAUDE.md「再発防止策」）。
