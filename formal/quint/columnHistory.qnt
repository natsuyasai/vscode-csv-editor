/// 通常モードの列の挿入・削除・移動と、元に戻す / やり直し
///
/// 写している実装:
/// - webview-ui/src/hooks/useHistory.ts（表全体のスナップショットの履歴）
/// - webview-ui/src/components/editable-table/EditableTable.tsx（insertColumnSettings / deleteColumnSettings /
///   _moveColumns / remapSortAndFilters）と webview-ui/src/utilities/indexKeyRemap.ts
///
/// 抽象化: 列は番号（列の実体）の並びで表す。設定（ソート・フィルター・列幅・文字寄せ）は列の位置をキーに持ち、
/// 値には設定した列の実体を入れておく（正しい列に付いているかを調べるため）。行の高さも同じ形。
module columnHistory {
  /// 元に戻す / やり直しで設定も付け替えるか（0.0.6 は false）
  const RESTORE_SETTINGS: bool

  pure val MAX_COLUMNS = 4
  pure val MAX_OPS = 4

  type Settings = int -> int
  /// removed は、その列が表から消える間だけ覚えておく設定（削除した列、挿入を元に戻した列）
  type Change =
    | Insert({ index: int, removed: Settings })
    | Delete({ index: int, removed: Settings })
    | Move({ from: int, to: int })
  type Entry = { columns: List[int], change: Change }

  var columns: List[int]
  var settings: Settings
  var history: List[Entry]
  var redoHistory: List[Entry]
  var nextColumn: int
  var ops: int
  /// 利用者が設定した列（実体）
  var configured: Set[int]

  pure def insertAt(l: List[int], i: int, x: int): List[int] =
    l.slice(0, i).append(x).concat(l.slice(i, l.length()))
  pure def removeAt(l: List[int], i: int): List[int] =
    l.slice(0, i).concat(l.slice(i + 1, l.length()))

  /// indexKeyRemap.ts の shiftOnInsert / shiftOnDelete / remapOnMove
  pure def shiftOnInsert(s: Settings, index: int): Settings =
    s.keys().map(k => (if (k >= index) k + 1 else k, s.get(k))).setToMap()
  pure def shiftOnDelete(s: Settings, index: int): Settings =
    s.keys().exclude(Set(index)).map(k => (if (k > index) k - 1 else k, s.get(k))).setToMap()
  pure def movedKey(k: int, from: int, target: int): int =
    if (k == from) target
    else if (from < target and k > from and k <= target) k - 1
    else if (from > target and k >= target and k < from) k + 1
    else k
  pure def remapOnMove(s: Settings, from: int, target: int): Settings =
    s.keys().map(k => (movedKey(k, from, target), s.get(k))).setToMap()

  pure def merge(a: Settings, b: Settings): Settings =
    a.keys().union(b.keys()).mapBy(k => if (b.keys().contains(k)) b.get(k) else a.get(k))

  pure def at(s: Settings, index: int): Settings =
    s.keys().intersect(Set(index)).mapBy(k => s.get(k))

  /// 変更を行う（やり直す）向きの付け替え
  pure def forward(s: Settings, change: Change): Settings = match change {
    | Insert(c) => merge(shiftOnInsert(s, c.index), c.removed)
    | Delete(c) => shiftOnDelete(s, c.index)
    | Move(m) => remapOnMove(s, m.from, m.to)
  }
  /// 変更を取り消す向きの付け替え
  pure def backward(s: Settings, change: Change): Settings = match change {
    | Insert(c) => shiftOnDelete(s, c.index)
    | Delete(c) => merge(shiftOnInsert(s, c.index), c.removed)
    | Move(m) => remapOnMove(s, m.to, m.from)
  }
  /// 列が消える向きのときに、その列の設定を覚える
  pure def rememberOnRedo(s: Settings, change: Change): Change = match change {
    | Insert(c) => Insert({ index: c.index, removed: Map() })
    | Delete(c) => Delete({ index: c.index, removed: at(s, c.index) })
    | Move(m) => Move(m)
  }
  pure def rememberOnUndo(s: Settings, change: Change): Change = match change {
    | Insert(c) => Insert({ index: c.index, removed: at(s, c.index) })
    | Delete(c) => Delete({ index: c.index, removed: Map() })
    | Move(m) => Move(m)
  }

  action init = all {
    columns' = [1, 2, 3], settings' = Map(), history' = [], redoHistory' = [],
    nextColumn' = 4, ops' = 0, configured' = Set(),
  }

  action edit(table: List[int], change: Change): bool = all {
    ops < MAX_OPS, ops' = ops + 1,
    history' = history.append({ columns: columns, change: change }), redoHistory' = [],
    columns' = table, settings' = forward(settings, change),
  }

  action insertColumn = all {
    columns.length() < MAX_COLUMNS,
    nondet i = 0.to(columns.length()).oneOf()
    edit(insertAt(columns, i, nextColumn), Insert({ index: i, removed: Map() })),
    nextColumn' = nextColumn + 1, configured' = configured,
  }
  action deleteColumn = all {
    columns.length() > 1,
    nondet i = columns.indices().oneOf()
    edit(removeAt(columns, i), Delete({ index: i, removed: at(settings, i) })),
    nextColumn' = nextColumn, configured' = configured,
  }
  action moveColumn = all {
    nondet from = columns.indices().oneOf()
    nondet target = columns.indices().oneOf()
    all {
      from != target,
      edit(insertAt(removeAt(columns, from), target, columns[from]), Move({ from: from, to: target })),
    },
    nextColumn' = nextColumn, configured' = configured,
  }
  /// フィルターや列幅を設定する（履歴には残らない）
  action configure = all {
    nondet i = columns.indices().oneOf()
    all {
      settings' = settings.put(i, columns[i]),
      configured' = configured.union(Set(columns[i])),
    },
    columns' = columns, history' = history, redoHistory' = redoHistory,
    nextColumn' = nextColumn, ops' = ops,
  }
  action undo = all {
    history.length() > 0,
    val entry = history[history.length() - 1]
    all {
      history' = history.slice(0, history.length() - 1),
      redoHistory' = redoHistory.append({ columns: columns, change: rememberOnUndo(settings, entry.change) }),
      columns' = entry.columns,
      settings' = if (RESTORE_SETTINGS) backward(settings, entry.change) else settings,
    },
    nextColumn' = nextColumn, ops' = ops, configured' = configured,
  }
  action redo = all {
    redoHistory.length() > 0,
    val entry = redoHistory[redoHistory.length() - 1]
    all {
      redoHistory' = redoHistory.slice(0, redoHistory.length() - 1),
      history' = history.append({ columns: columns, change: rememberOnRedo(settings, entry.change) }),
      columns' = entry.columns,
      settings' = if (RESTORE_SETTINGS) forward(settings, entry.change) else settings,
    },
    nextColumn' = nextColumn, ops' = ops, configured' = configured,
  }

  action step = any { insertColumn, deleteColumn, moveColumn, configure, undo, redo }

  /// 設定は、設定した列に付いたまま
  val settingsFollowColumn = settings.keys().forall(i =>
    i >= 0 and i < columns.length() and settings.get(i) == columns[i])
  /// 表にある列の設定は、削除を元に戻した後も残っている
  val settingsSurvive = columns.indices().forall(i =>
    configured.contains(columns[i]) implies settings.keys().contains(i))

  val inv = and { settingsFollowColumn, settingsSurvive }
}

module columnHistoryLegacy {
  import columnHistory(RESTORE_SETTINGS = false).*
}
module columnHistoryFixed {
  import columnHistory(RESTORE_SETTINGS = true).*
}
