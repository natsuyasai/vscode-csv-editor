---
description: "Storybook駆動でUI開発を行う（Story-Firstワークフロー）。Reactコンポーネントの新規作成・修正時に使う"
user-invocable: true
argument-hint: "開発対象のコンポーネント名や機能の説明"
---

# Storybook駆動UI開発

Storybook MCP が使える場合はその指示を先に取得する（条件は CLAUDE.md「開発原則」）。使えない場合も以下の規約に従う。

## 進め方

コンポーネントより先に Story と play function を書き、失敗を確認してから実装する。既存コンポーネントの修正でも、先に Story を追加・更新する。

## 規約

- 新規コンポーネントは、本体 / `<Name>.module.scss` / `<Name>.stories.tsx` / `<Name>.spec.tsx` を同じディレクトリに置く。置き場所と構成は近くの既存コンポーネントに合わせる。
- 新しく書く Story には `play` を付け、Story 名（`name`）は日本語にする。
- ライト / ダーク両テーマの Story を用意する。`data-theme` を付けた `div` の decorator で包む（ダークは `backgroundColor: "#1e1e1e"` も指定）。
- 色は VSCode のテーマ変数（CSS 変数）を使う。

## 参考

- `webview-ui/src/large/LargeModeBanner/LargeModeBanner.stories.tsx` — テーマ別 Story と play function
- `webview-ui/src/components/header/Header.stories.tsx` — コンポーネント Story
- `webview-ui/src/App.*.stories.tsx` — アプリ全体の結合テスト（ヘルパーは `@/test-utils/appStoryUtils`）

## テスト実行

`webview-ui` で `timeout 900 pnpm exec vitest --project storybook --run`（初回は `pnpm exec playwright install chromium`）。
