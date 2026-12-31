/*
 * 大容量モードの保存: 行のハンドルを、保存したファイルの行番号に付け替える
 *
 * 写している実装: src/large/largeCsvDocument.ts（HandleRemap）と src/shared/large/rowStore.ts（segments）
 *
 * ハンドル 0 はヘッダー、正は元のファイルの行番号、負は追加した行。
 * 保存する並び file は、元の行（昇順のまま。編集した行・削除した行を含む）と追加した行からなる。
 */
module handleRemap
open util/integer

abstract sig Row { handle: Int }
-- 元のファイルの行。edited は内容を書き換えた行（segments では1行ずつの区間になる）
sig Original extends Row {}
sig Added extends Row {}
sig Edited in Original {}

one sig Saved { rows: seq Row }

fact Handles {
  all disj a, b: Row | a.handle != b.handle
  all r: Original | r.handle >= 0
  all r: Added | r.handle < 0
  some Original implies some r: Original | r.handle = 0
}
fact SavedOrder {
  all disj i, j: Saved.rows.inds | Saved.rows[i] != Saved.rows[j]
  -- 行の移動は無いので、元の行は昇順に並ぶ
  all i, j: Saved.rows.inds |
    (i < j and Saved.rows[i] + Saved.rows[j] in Original) implies
      Saved.rows[i].handle < Saved.rows[j].handle
}

-- 書き換えていない元の行の連続した区間（start・end はハンドル、newStart は保存したファイルでの位置）
pred copied[i: Int] { i in Saved.rows.inds and Saved.rows[i] in Original - Edited }
pred continues[i: Int] {
  copied[i] and copied[minus[i, 1]] and
    Saved.rows[i].handle = plus[Saved.rows[minus[i, 1]].handle, 1]
}
pred segmentStart[i: Int] { copied[i] and not continues[i] }
pred inSegment[h, from: Int] {
  segmentStart[from]
  h >= Saved.rows[from].handle
  let offset = minus[h, Saved.rows[from].handle] |
    all i: Saved.rows.inds | (i > from and i <= plus[from, offset]) implies continues[i]
  plus[from, minus[h, Saved.rows[from].handle]] in Saved.rows.inds
}

-- HandleRemap.map: 書き換えた行・追加した行は表引き、それ以外は区間の始まりからの距離
fun remap[h: Int]: set Int {
  { p: Saved.rows.inds | let r = Saved.rows[p] | (r in Added + Edited and r.handle = h) } +
  { p: Saved.rows.inds | some from: Saved.rows.inds |
      inSegment[h, from] and p = plus[from, minus[h, Saved.rows[from].handle]] }
}

-- 保存した行のハンドルは、ちょうどその行の新しい位置になる
assert RemapFindsRow {
  all p: Saved.rows.inds | remap[Saved.rows[p].handle] = p
}
-- 削除した行のハンドルは、どの行にも当たらない
assert DeletedRowIsNotFound {
  all r: Row - Saved.rows.elems | no remap[r.handle]
}
-- わざと弱めた版: 区間の中かどうかを確かめないと、削除した行が別の行に当たる
assert MutantIgnoresSegmentEnd {
  all r: Original - Saved.rows.elems |
    no from: Saved.rows.inds | segmentStart[from] and r.handle > Saved.rows[from].handle
}

run Example { some Added & Saved.rows.elems and some Edited & Saved.rows.elems and
  some Original - Saved.rows.elems and #Saved.rows > 3 } for 5 but 5 seq, 4 int expect 1
check RemapFindsRow for 5 but 5 seq, 4 int expect 0
check DeletedRowIsNotFound for 5 but 5 seq, 4 int expect 0
check MutantIgnoresSegmentEnd for 5 but 5 seq, 4 int expect 1
