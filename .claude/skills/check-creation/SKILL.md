---
description: "開発フロー[5] 品質チェック（format, typecheck, lint, test, build）をルートとwebview-uiの両方で実行"
user-invocable: true
---

# 品質チェック（フロー Phase 5）

Git Bash で上から順に実行する（PowerShell の `timeout` は別のコマンドなので使わない）。

```bash
# ルート
pnpm run format
pnpm run check-types
pnpm run lint

# webview-ui
cd webview-ui
pnpm run format
pnpm run check-types
pnpm run lint
timeout 600 pnpm exec vitest --project unit --run
timeout 900 pnpm exec vitest --project storybook --run   # 初回は pnpm exec playwright install chromium
pnpm run build-storybook
cd ..

# 拡張機能のテスト（実 webview を読み込むので、先に webview をビルドする）
pnpm run build:webview
timeout 400 pnpm test
```

`scripts/` を変更した場合は、ルートで `pnpm run test:scripts` も実行する。

## 完了条件

- すべてエラー・警告なしで通ること。途中で修正したら、最初からすべて実行し直す。
- 時間切れは成功とみなさない。1ファイルずつ実行して、ハングするテストを特定して直す。
- 実行できなかったチェックがあれば、理由とともに報告する。

## 抑制コメント

`eslint-disable` / `@ts-ignore` / `@ts-expect-error` は可能な限り使わない。やむを得ず使う場合は理由を併記する（例: `// eslint-disable-next-line jsx-a11y/no-static-element-interactions -- コンテキストメニューの起点に onContextMenu が必要`）。
