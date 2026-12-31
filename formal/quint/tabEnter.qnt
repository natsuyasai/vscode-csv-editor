/// Tab で進んだ後の Enter（Tab を始めた列の次の行へ戻る）
///
/// 写している実装:
/// - 通常モード: webview-ui/src/hooks/useGridNavigation.ts（tabOriginRef / moveByTab / moveByEnter）
/// - 大容量モード: webview-ui/src/large/LargeTable/useLargeTableEditing.ts（tabTarget / enterTarget）
module tabEnter {
  /// Tab・Enter 以外で選択が動いたら、Tab を始めた列を忘れるか（0.0.6 は false）
  const FORGET_ON_MOVE: bool
  /// 最後の行の Enter では動かないか（0.0.6 の通常モードは true、大容量モードは false）
  const STAY_AT_BOTTOM: bool

  pure val ROWS = 3
  pure val COLS = 3

  type Cell = { row: int, col: int }

  var cell: Cell
  /// 実装が覚えている、Tab を始めた列と Tab で最後に移った先
  var origin: { active: bool, col: int, at: Cell }
  /// 直前まで Tab だけで動いてきたときの、始めた列（仕様）
  var chain: { active: bool, col: int }
  var enterOk: bool

  pure def noOrigin: { active: bool, col: int, at: Cell } =
    { active: false, col: 0, at: { row: 0, col: 0 } }

  action init = all {
    cell' = { row: 0, col: 0 }, origin' = noOrigin, chain' = { active: false, col: 0 }, enterOk' = true,
  }

  action tab = all {
    val index = cell.row * COLS + cell.col + 1
    val target = if (index < ROWS * COLS) { row: index / COLS, col: index % COLS } else cell
    all {
      target != cell,
      cell' = target,
      origin' = {
        active: true, at: target,
        col: if (origin.active and origin.at == cell) origin.col else cell.col,
      },
      chain' = if (chain.active) chain else { active: true, col: cell.col },
    },
    enterOk' = enterOk,
  }

  action enter = all {
    val last = cell.row == ROWS - 1
    val row = if (last) cell.row else cell.row + 1
    val returns = origin.active and origin.at == cell and not(last and STAY_AT_BOTTOM)
    val target = { row: row, col: if (returns) origin.col else cell.col }
    val expected =
      if (last) cell else { row: row, col: if (chain.active) chain.col else cell.col }
    all { cell' = target, enterOk' = (enterOk and target == expected) },
    origin' = noOrigin, chain' = { active: false, col: 0 },
  }

  /// 矢印キー・クリック・検索などで別のセルへ移る
  action moveElsewhere = all {
    nondet row = 0.to(ROWS - 1).oneOf()
    nondet col = 0.to(COLS - 1).oneOf()
    all {
      { row: row, col: col } != cell,
      cell' = { row: row, col: col },
    },
    origin' = if (FORGET_ON_MOVE) noOrigin else origin,
    chain' = { active: false, col: 0 }, enterOk' = enterOk,
  }

  action step = any { tab, enter, moveElsewhere }

  /// Enter は、Tab だけで進んできたときは始めた列の次の行へ、そうでなければ真下へ移る。最後の行では動かない
  val enterReturns = enterOk
  val inv = enterReturns
}

module tabEnterLegacyNormal {
  import tabEnter(FORGET_ON_MOVE = false, STAY_AT_BOTTOM = true).*
}
module tabEnterLegacyLarge {
  import tabEnter(FORGET_ON_MOVE = true, STAY_AT_BOTTOM = false).*
}
module tabEnterFixed {
  import tabEnter(FORGET_ON_MOVE = true, STAY_AT_BOTTOM = true).*
}
