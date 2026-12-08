# webview-ui

CSVエディタのWebview部分（React + Vite）です。拡張機能側（`src/`）から読み込まれ、テーブルUIを描画します。

## セットアップ

リポジトリのルートで実行します（pnpm workspace のため、`webview-ui` の依存関係も入ります）。

```bash
pnpm install
```

`postinstall` でコードアイコンのフォントを `src/icons/` にコピーします。

## 主なコマンド

| コマンド | 内容 |
| --- | --- |
| `pnpm start` | Vite の開発サーバーを起動（Webview 単体での確認用） |
| `pnpm run build` | 型チェックのうえ本番用ビルド（`build/`） |
| `pnpm run preview` | ビルド結果をプレビュー |
| `pnpm test` | Vitest をウォッチモードで実行 |
| `pnpm run test:unit` | 単体テストを 1 回実行（`unit` プロジェクト） |
| `pnpm run test:story` | Storybook のストーリーテストを実行 |
| `pnpm run test:property` | プロパティベーステスト（`*.property.spec.ts`）を実行 |
| `pnpm run storybook` | Storybook を起動（ポート 6006） |
| `pnpm run build-storybook` | Storybook の静的ビルド |
| `pnpm run check-types` | TypeScript の型チェック（`tsc --build`） |
| `pnpm run lint` | ESLint と markuplint を実行 |
| `pnpm run format` | Prettier で整形 |

## 補足

- ルートの `pnpm run build:webview` から本ディレクトリの `pnpm run build` が呼ばれ、拡張機能のパッケージに含まれます。
- テストは対象コードと同じディレクトリに配置します（コロケーション）。共通ヘルパーは `src/test-utils/` にあります。
