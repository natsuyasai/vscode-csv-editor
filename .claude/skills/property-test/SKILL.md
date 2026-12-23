---
description: "開発フロー[4] 実装完了後、仕様が明確かつコードから実装可能な場合にfast-checkでプロパティベーステストを作成する"
user-invocable: true
argument-hint: "プロパティベーステスト対象のモジュール/機能名"
---

# プロパティベーステスト（フロー Phase 4）

`fast-check` でプロパティベーステストを作成する。

## 作成可否の判断（最初に行う）

常に成り立つ性質を明確に言語化でき、対象が純粋関数・決定的なロジックである場合だけ作成する。満たさない場合は無理に作成せず、理由を報告する。

このプロジェクトで適した対象: CSV/TSV のパースとエスケープの往復、選択範囲・並び替え・フィルタ・検索の行操作、undo/redo、リサイズ幅の範囲、通常モードと大容量モードの規則の一致。

## 配置と実行

- 対象コードと同じディレクトリに `<Name>.property.spec.ts` を置く。参考: `webview-ui/src/hooks/*.property.spec.ts`、`src/shared/**/*.property.spec.ts`（`src/shared` は CLAUDE.md の spec の注意に従う）
- 実行: `webview-ui` で `timeout 600 pnpm run test:property`

失敗したら、報告されたシードと縮小結果で再現させて原因を特定する。再実行で通っても「フレーク」として片付けない。

終わったら `/check-creation` へ進む。
