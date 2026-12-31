/*
 * 通常モードの切り取り → 貼り付け（元のセルは貼り付けたときに空にする）
 *
 * 写している実装: webview-ui/src/hooks/useCellSelection.ts（copySelection / handlePaste）
 *
 * 行は表示の位置で扱い、書き込みはデータの位置へ変換する（dataRow。ソート中は順番が違う）。
 * 切り取りの貼り付けかどうかは、クリップボードの文字列が切り取ったときと同じかで見分ける。
 */
module cutPaste
open util/integer

abstract sig Value {}
one sig Blank extends Value {}
sig Text extends Value {}

sig ViewRow { dataRow: one DataRow, row: one Int }
sig DataRow {}
fact {
  all disj a, b: ViewRow | a.dataRow != b.dataRow and a.row != b.row
  all r: ViewRow | r.row >= 0 and r.row < #ViewRow
}
fun Rows: set Int { ViewRow.row }
fun Cols: set Int { 0 + 1 + 2 }

one sig Clip {
  top, left, bottom, right: Int,   -- 切り取った範囲
  toTop, toLeft: Int               -- 貼り付け先の左上
}
-- OS のクリップボードが改行を CRLF に書き換えるか（Windows）。複数行のときだけ文字列が変わる
one sig Os { rewritesEol: lone Clip }
sig Before { cell: DataRow -> Int -> lone Value }

fact Shapes {
  Clip.top + Clip.bottom in Rows and Clip.left + Clip.right in Cols
  Clip.top <= Clip.bottom and Clip.left <= Clip.right
  Clip.toTop in Rows and Clip.toLeft in Cols
  plus[Clip.toTop, minus[Clip.bottom, Clip.top]] in Rows
  plus[Clip.toLeft, minus[Clip.right, Clip.left]] in Cols
  all b: Before, d: DataRow, c: Cols | one b.cell[d][c]
}

pred inSource[r, c: Int] {
  r >= Clip.top and r <= Clip.bottom and c >= Clip.left and c <= Clip.right
}
pred inTarget[r, c: Int] {
  r >= Clip.toTop and r <= plus[Clip.toTop, minus[Clip.bottom, Clip.top]]
  c >= Clip.toLeft and c <= plus[Clip.toLeft, minus[Clip.right, Clip.left]]
}
fun at[b: Before, r, c: Int]: set Value { b.cell[row.r.dataRow][c] }

pred textChanged { some Os.rewritesEol and Clip.top < Clip.bottom }

-- 貼り付けた後の値。recognized は「切り取った内容の貼り付け」と見分けられたとき
fun pasted[b: Before, r, c: Int, recognized: set Clip]: set Value {
  inTarget[r, c]
    implies at[b, plus[Clip.top, minus[r, Clip.toTop]], plus[Clip.left, minus[c, Clip.toLeft]]]
  else (some recognized and inSource[r, c]) implies Blank
  else at[b, r, c]
}
fun legacyRecognized: set Clip { { c: Clip | not textChanged } }
fun fixedRecognized: set Clip { Clip }  -- 改行の違いを無視して比べる

pred movesCells[recognized: set Clip] {
  all b: Before, r: Rows, c: Cols {
    -- 貼り付け先は、切り取った値になる
    inSource[r, c] implies
      pasted[b, plus[Clip.toTop, minus[r, Clip.top]], plus[Clip.toLeft, minus[c, Clip.left]], recognized]
        = at[b, r, c]
    -- 元のセルは、貼り付け先と重ならなければ空になる
    (inSource[r, c] and not inTarget[r, c]) implies pasted[b, r, c, recognized] = Blank
    -- ほかのセルは変わらない
    (not inSource[r, c] and not inTarget[r, c]) implies pasted[b, r, c, recognized] = at[b, r, c]
  }
}

assert LegacyCutMoves { movesCells[legacyRecognized] }
assert FixedCutMoves { movesCells[fixedRecognized] }

run Overlap { some r: Rows, c: Cols | inSource[r, c] and inTarget[r, c] and Clip.top != Clip.toTop }
  for 4 but 1 Before, 5 int expect 1
check LegacyCutMoves for 4 but 1 Before, 5 int expect 1
check FixedCutMoves for 4 but 1 Before, 5 int expect 0
