/*
 * 行の並びとテキストの対応（末尾の改行と空の行）
 *
 * 写している実装:
 * - src/shared/csv/applyRowOpsToText.ts（末尾改行の有無を保って書き出す）と src/shared/csv/rowScanner.ts（scanRows）
 * - 比べる相手: src/large/largeCsvWriter.ts（最後の行が空になるときは末尾に改行を付ける）
 *
 * テキストは「行と区切り」で表す: 行 n 個の間に区切りがあり、末尾に区切りがあるかを trailing で表す。
 */
module rowText
open util/integer

abstract sig Row {}
sig Filled extends Row {}
sig Empty extends Row {}  -- 書き出すと空文字列になる行（1列だけの表の空のセル）

one sig Doc { rows: seq Row }
one sig Format { trailing: lone Doc }  -- 元のファイルが改行で終わっているか

pred lastIsEmpty { Doc.rows.last in Empty }

-- 書き出したテキストの末尾に区切りがあるか
pred legacyEndsWithEol { some Format.trailing }
pred fixedEndsWithEol { some Format.trailing or lastIsEmpty }

-- scanRows: 最後の区切りの後に何も無ければ、そこに行は無い
fun readBack[endsWithEol: set Doc]: seq Row {
  (no endsWithEol and lastIsEmpty) implies Doc.rows.butlast else Doc.rows
}

-- 書き出して読み直すと、同じ行の並びになる
assert LegacyRoundTrip { readBack[{ d: Doc | legacyEndsWithEol }] = Doc.rows }
assert FixedRoundTrip { readBack[{ d: Doc | fixedEndsWithEol }] = Doc.rows }
-- 最後の行が空でなければ、末尾の改行の有無は変わらない
assert FixedKeepsTrailing { not lastIsEmpty implies (fixedEndsWithEol iff some Format.trailing) }

check LegacyRoundTrip for 6 but 6 seq, 4 int expect 1
check FixedRoundTrip for 6 but 6 seq, 4 int expect 0
check FixedKeepsTrailing for 6 but 6 seq, 4 int expect 0
