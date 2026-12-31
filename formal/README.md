# 形式モデル（Quint / Alloy）

編集・同期・保存の動きをモデルにして、守るべき性質が崩れる順番が無いかを調べる。
テストは書いた順番しか試さないが、モデル検査は（小さな範囲の）すべての順番を試す。

拡張機能の配布物（VSIX）には含まれない（`.vscodeignore` は許可したものだけを入れる）。

## モデルと対応するコード

| モデル | 写しているコード | 守るべき性質 |
|--------|------------------|--------------|
| `quint/normalSync.qnt` | `src/editor/csvEditorProvider.ts`、`webview-ui/src/App.tsx`、`useCellSelection.ts` の貼り付け | 外部の変更を消さない。編集を黙って捨てない。作り直した後の編集を巻き込まない。最後に表示と文書が一致する |
| `quint/columnHistory.qnt` | `useHistory.ts`、`useUpdateCsvArray.ts`、`useStructureSettings.ts` | 元に戻す・やり直しの後も、列の設定が同じ列に付いている。消した列の設定が戻る |
| `quint/largeRowEdit.qnt` | `largeEditOps.ts`、`LargeCsvDocument.applyOps`、`RemoteRowSource.ts` | 1つの編集は、その列だけを変える |
| `quint/largeDocument.qnt` | `LargeCsvDocument` の保存・読み直し・復元、`largeCsvWriter.ts`、`largeFileWatcher.ts` | 外部の変更を上書きしない。行の位置の表がファイルと合う。未保存の変更がバックアップから漏れない |
| `quint/tabEnter.qnt` | `useGridNavigation.ts`、`useLargeTableEditing.ts` | Tab の後の Enter は、続けて Tab で進んだときだけ始めた列へ戻る |
| `alloy/columnRemap.als` | `indexKeyRemap.ts`、`columnIdRemap.ts`、`structureChange.ts` | 挿入・削除・移動の付け替えが正しく、逆向きで元に戻る |
| `alloy/handleRemap.als` | `LargeCsvDocument` の `HandleRemap` | 保存をまたいだ編集が、保存後の同じ行に当たる |
| `alloy/viewOrder.als` | `src/shared/large/viewOrder.ts`、`rowStore.ts` | 絞り込み・ソート中の挿入が選んだ行の隣に入る。削除を元に戻すと同じ場所に戻る |
| `alloy/cutPaste.als` | `useCellSelection.ts` の切り取り | 切り取りの貼り付けで、元のセルが消える |
| `alloy/rowText.als` | `src/shared/csv/applyRowOpsToText.ts`、`largeCsvWriter.ts` | 書いて読み直しても行数が変わらない |

## 検査のしかたと、言えること

モデルごとに、直す前（`Legacy`）・直した後（`Fixed`）・わざと壊したもの（`Without…` / `Mutant`）がある。
直す前と壊したものは**反例が見つかること**を、直した後は**見つからないこと**を期待値として `checks.json`
（Alloy は `expect`）に書いてある。モデルが何でも通してしまっていないことを、これで確かめる。

- **Alloy**: 書いてある大きさ（行・列は5〜6個まで）の中で網羅する。
- **Quint（TLC）**: モデルの範囲（編集の回数や列の数に上限がある）で到達できる状態を網羅する。CI で実行する。
- **Quint（simulate）**: 乱数でたどるだけで、見つからなくても「無い」とは言えない。手元で素早く試すためのもの。

どれもモデルについての検査で、コードそのものの証明ではない。見つかった反例は、対応するテストにして
コードでも確かめている（`largeDocument.feature`、`csvIncrementalSync.feature`、`EditableTable.keepSettings.spec.tsx` など）。

モデルで表していないもの: 保存の直前の確認からファイルを置き換えるまでのごく短い間の外部変更（防げない）、
VS Code 自身の動き、描画、性能。

## 実行

GitHub Actions の `Formal models` が、`formal/` の変更時と手動実行で全てを検査する。手元では次のとおり。

```sh
# Quint: @informalsystems/quint 0.35.1 を入れておく（QUINT で場所を指定できる）
node formal/run.mjs quint simulate   # 乱数
node formal/run.mjs quint tlc        # 網羅（Java 17 以上。初回に TLC をダウンロードする）

# Alloy: Alloy 6.2.0 の org.alloytools.alloy.dist-6.2.0.jar（Java 17 以上）
ALLOY_JAR=/path/to/org.alloytools.alloy.dist-6.2.0.jar node formal/run.mjs alloy
```

`MODEL=normalSync` のように絞り込める。`SAMPLES` / `STEPS` は乱数の回数と長さ、`JOBS` は並列数。

## 変えるとき

対応するコードの順番や条件（いつ送る・いつ捨てる・どの行に当てる）を変えたら、モデルも合わせて変える。
新しい不具合を見つけたら、先にモデルで反例が出ることを確かめてから直すと、似た順番もまとめて調べられる。
