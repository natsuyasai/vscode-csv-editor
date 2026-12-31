/*
 * 大容量モードのソート・フィルタ中の、行の挿入と、削除の取り消し
 *
 * 写している実装:
 * - src/shared/large/rowStore.ts（insertRows）と src/shared/large/viewOrder.ts（insert / remove / insertBatch /
 *   applyStoreOpToView）、webview-ui/src/large/LargeTable/largeEditOps.ts（insertRowOp）
 * - 比べる相手: 通常モードの webview-ui/src/hooks/useRowColumnOperations.ts（insertRowsBySelection）
 *
 * file はファイル上の並び、view はソート・フィルタを当てた表示の並び（file の行の一部を並べ替えたもの）。
 */
module viewOrder
open util/integer

sig Row {}
one sig Table { file: seq Row, view: seq Row }

fact {
  all disj i, j: Table.file.inds | Table.file[i] != Table.file[j]
  all disj i, j: Table.view.inds | Table.view[i] != Table.view[j]
  Table.view.elems in Table.file.elems
}

-- before の直前に入れる（並びに無ければ末尾）
fun insertBefore[s: seq Row, below: lone Row, r: Row]: seq Row {
  some below & s.elems implies s.insert[s.idxOf[below], r] else s.add[r]
}
fun insertAfter[s: seq Row, above: Row, r: Row]: seq Row {
  above in s.elems implies s.insert[plus[s.idxOf[above], 1], r] else s.add[r]
}
pred directlyBelow[s: seq Row, above, r: Row] { s.idxOf[r] = plus[s.idxOf[above], 1] }

pred newRow[r: Row] { r not in Table.file.elems and #Table.file < 5 }

-- 0.0.6: 「下に挿入」は、表示で次にある行の直前（無ければ末尾）に入れる
assert LegacyInsertBelow {
  all v: Table.view.elems, r: Row | newRow[r] implies
    let nextShown = Table.view[plus[Table.view.idxOf[v], 1]] | {
      directlyBelow[insertBefore[Table.view, nextShown, r], v, r]
      directlyBelow[insertBefore[Table.file, nextShown, r], v, r]
    }
}
-- 直した後: 選んだ行の直後に入れる。表示でもファイルでもすぐ下になる（通常モードと同じ）
assert FixedInsertBelow {
  all v: Table.view.elems, r: Row | newRow[r] implies {
    directlyBelow[insertAfter[Table.view, v, r], v, r]
    directlyBelow[insertAfter[Table.file, v, r], v, r]
  }
}
-- 「上に挿入」は、表示でもファイルでもすぐ上になる
assert InsertAbove {
  all v: Table.view.elems, r: Row | newRow[r] implies {
    directlyBelow[insertBefore[Table.view, v, r], r, v]
    directlyBelow[insertBefore[Table.file, v, r], r, v]
  }
}

-- 削除を元に戻す: 除いた行ごとに、直後にあった残る行（next）と除く前の位置を覚え、next の直前に位置の順で戻す
fun nextKept[gone: set Row, r: Row]: Int {
  min[{ i: Table.view.inds | i > Table.view.idxOf[r] and Table.view[i] not in gone }]
}
-- 戻した後の並びで a が b より前か（insertBatch の規則。next が無い行は末尾）
fun slot[gone: set Row, r: Row]: Int {
  r not in gone implies Table.view.idxOf[r]
  else (some nextKept[gone, r] implies nextKept[gone, r] else #Table.view)
}
pred restoredBefore[gone: set Row, a, b: Row] {
  slot[gone, a] < slot[gone, b] or
  (slot[gone, a] = slot[gone, b] and a in gone and
    (b not in gone or Table.view.idxOf[a] < Table.view.idxOf[b]))
}
assert UndoDeleteRestoresView {
  all gone: set Row, disj a, b: Table.view.elems | gone in Table.view.elems implies
    (restoredBefore[gone, a, b] iff Table.view.idxOf[a] < Table.view.idxOf[b])
}
-- わざと壊した版: 除く前の位置の順を使わない
assert MutantRestoreIgnoresOrder {
  all gone: set Row, disj a, b: Table.view.elems |
    (gone in Table.view.elems and Table.view.idxOf[a] < Table.view.idxOf[b]) implies
      slot[gone, a] < slot[gone, b]
}

check LegacyInsertBelow for 5 but 5 seq, 5 int expect 1
check FixedInsertBelow for 5 but 5 seq, 5 int expect 0
check InsertAbove for 5 but 5 seq, 5 int expect 0
check UndoDeleteRestoresView for 5 but 5 seq, 5 int expect 0
check MutantRestoreIgnoresOrder for 5 but 5 seq, 5 int expect 1
