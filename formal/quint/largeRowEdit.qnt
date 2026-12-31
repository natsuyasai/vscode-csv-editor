/// 大容量モードのセルの編集と、VSCode の元に戻すが重なったとき
///
/// 写している実装:
/// - webview-ui/src/large/LargeTable/useLargeTableEditing.ts（startEditing の snapshot / sendValue）、
///   useLargeRangeActions.ts と rowSource/RemoteRowSource.ts（fetchRows → 行全体の setRow）
/// - src/large/largeCsvDocument.ts（applyOps / undo）と src/shared/large/editStack.ts
///
/// 抽象化: 1行2列だけを見る。値は変更の番号。Ctrl+Z は VSCode が処理するので、webview の編集中にも文書が変わる。
module largeRowEdit {
  /// setRow に書き換えた列を添え、文書がほかの列を今の値のまま残すか（0.0.6 は false。行全体で置き換える）
  const MERGE_COLUMNS: bool

  pure val MAX_VALUES = 3

  type Row = int -> int
  type SetRow = { row: Row, col: int }

  var doc: Row
  var history: List[Row]
  /// webview のキャッシュにある行
  var cache: Row
  /// 編集（または貼り付け先の取り寄せ）を始めたときの行の内容
  var editing: { active: bool, col: int, snapshot: Row }
  var toExt: List[SetRow]
  var toWeb: List[Row]
  var values: int
  /// 編集した列のほかも書き換えたことがあるか
  var clobbered: bool

  pure val COLUMNS = Set(0, 1)
  pure val blank: Row = COLUMNS.mapBy(_ => 0)

  action init = all {
    doc' = blank, history' = [], cache' = blank,
    editing' = { active: false, col: 0, snapshot: blank },
    toExt' = [], toWeb' = [], values' = 0, clobbered' = false,
  }

  action docUnchanged = all {
    doc' = doc, history' = history, toWeb' = toWeb, clobbered' = clobbered,
  }

  action startEditing = all {
    not(editing.active), values < MAX_VALUES,
    nondet col = COLUMNS.oneOf()
    editing' = { active: true, col: col, snapshot: cache },
    cache' = cache, toExt' = toExt, values' = values,
    docUnchanged,
  }
  /// 確定する。始めた後に文書が変わっていれば、始めたときの行を元にする
  action commit = all {
    editing.active,
    editing' = { ...editing, active: false },
    val row = editing.snapshot.set(editing.col, values + 1)
    all {
      toExt' = toExt.append({ row: row, col: editing.col }),
      cache' = if (MERGE_COLUMNS) cache.set(editing.col, values + 1) else row,
    },
    values' = values + 1,
    docUnchanged,
  }
  action extReceive = all {
    toExt.length() > 0,
    val op = toExt.head()
    val updated = if (MERGE_COLUMNS) doc.set(op.col, op.row.get(op.col)) else op.row
    all {
      doc' = updated, history' = history.append(doc), toWeb' = toWeb.append(updated),
      clobbered' = or {
        clobbered, COLUMNS.exists(c => c != op.col and updated.get(c) != doc.get(c)),
      },
    },
    toExt' = toExt.tail(), cache' = cache, editing' = editing, values' = values,
  }
  /// Ctrl+Z（VSCode が文書の編集を取り消す）
  action undo = all {
    history.length() > 0,
    val previous = history[history.length() - 1]
    all { doc' = previous, toWeb' = toWeb.append(previous) },
    history' = history.slice(0, history.length() - 1),
    toExt' = toExt, cache' = cache, editing' = editing, values' = values, clobbered' = clobbered,
  }
  action webReceive = all {
    toWeb.length() > 0,
    cache' = toWeb.head(), toWeb' = toWeb.tail(),
    doc' = doc, history' = history, toExt' = toExt, editing' = editing, values' = values,
    clobbered' = clobbered,
  }

  action step = any { startEditing, commit, extReceive, undo, webReceive }

  /// セルの編集は、編集した列だけを書き換える（元に戻した値がほかの列に戻ってこない）
  val editsOnlyItsColumn = not(clobbered)
  /// 通信が落ち着いたら、表示と文書は同じになる
  val converges = (toExt.length() == 0 and toWeb.length() == 0) implies cache == doc

  val inv = and { editsOnlyItsColumn, converges }
}

module largeRowEditLegacy {
  import largeRowEdit(MERGE_COLUMNS = false).*
}
module largeRowEditFixed {
  import largeRowEdit(MERGE_COLUMNS = true).*
}
