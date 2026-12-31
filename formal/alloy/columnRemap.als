/*
 * 列（行）の位置をキーにした設定の付け替え
 *
 * 写している実装: webview-ui/src/utilities/indexKeyRemap.ts（shiftOnInsert / shiftOnDelete / remapOnMove）と、
 * それを使う EditableTable.tsx・useRowColumnOperations.ts（複数の削除は後ろから1つずつ付け替える）
 *
 * 表を列の実体の並び（seq）で表し、「実際に並びを変えた結果での位置」と「付け替えの式の結果」を比べる。
 */
module columnRemap
open util/integer

sig Column {}

pred distinctColumns[s: seq Column] { all disj i, j: s.inds | s[i] != s[j] }

-- indexKeyRemap.ts の式（設定を捨てるキーは none）
fun onInsert[k, at: Int]: Int { k >= at implies plus[k, 1] else k }
fun onDelete[k, at: Int]: Int { k = at implies none else (k > at implies minus[k, 1] else k) }
fun onMove[k, from, target: Int]: Int {
  k = from implies target
  else (from < target and k > from and k <= target) implies minus[k, 1]
  else (from > target and k >= target and k < from) implies plus[k, 1]
  else k
}

fun moved[s: seq Column, from, target: Int]: seq Column {
  s.delete[from].insert[target, s[from]]
}

-- 挿入しても、設定は同じ列に付いたまま
assert InsertKeepsColumn {
  all s: seq Column, at: Int, c: Column |
    (distinctColumns[s] and at >= 0 and at <= #s and #s < 5 and c not in s.elems) implies
      all k: s.inds | s.insert[at, c][onInsert[k, at]] = s[k]
}
-- 削除しても、残った列の設定は同じ列に付いたまま
assert DeleteKeepsColumn {
  all s: seq Column, at: s.inds | distinctColumns[s] implies
    all k: s.inds | k = at implies no onDelete[k, at] else s.delete[at][onDelete[k, at]] = s[k]
}
-- 移動しても、設定は同じ列に付いたまま
assert MoveKeepsColumn {
  all s: seq Column, from, target: s.inds | distinctColumns[s] implies
    all k: s.inds | moved[s, from, target][onMove[k, from, target]] = s[k]
}
-- 逆向きの付け替えで元に戻る（元に戻す・やり直しで使う）
assert Inverse {
  all k, at, from, target: Int |
    (k >= 0 and k < 5 and at >= 0 and at < 5 and from >= 0 and from < 5 and target >= 0 and target < 5) implies {
      onDelete[onInsert[k, at], at] = k
      onMove[onMove[k, from, target], target, from] = k
    }
}
-- 複数の列の削除は、後ろから順に付け替えれば正しい
assert DeleteTwoFromBack {
  all s: seq Column, a, b: s.inds | (distinctColumns[s] and a < b) implies
    all k: s.inds - (a + b) | s.delete[b].delete[a][onDelete[onDelete[k, b], a]] = s[k]
}
-- わざと壊した版: 前から順に付け替えると、ずれる（反例が見つかることを確かめる）
assert MutantDeleteTwoFromFront {
  all s: seq Column, a, b: s.inds | (distinctColumns[s] and a < b) implies
    all k: s.inds - (a + b) | s.delete[b].delete[a][onDelete[onDelete[k, a], b]] = s[k]
}

check InsertKeepsColumn for 5 but 5 seq, 5 int expect 0
check DeleteKeepsColumn for 5 but 5 seq, 5 int expect 0
check MoveKeepsColumn for 5 but 5 seq, 5 int expect 0
check Inverse for 5 but 5 int expect 0
check DeleteTwoFromBack for 5 but 5 seq, 5 int expect 0
check MutantDeleteTwoFromFront for 5 but 5 seq, 5 int expect 1
