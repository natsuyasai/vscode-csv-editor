/// 大容量モードの文書: 保存・外部変更・読み直し・バックアップ・元に戻す（Revert）
///
/// 写している実装:
/// - src/large/largeCsvDocument.ts（saveTo / fileState / restartIndex / reload / revert / backupData /
///   applyPendingRestore）、src/large/largeCsvWriter.ts（一時ファイル → rename）
/// - src/large/largeFileWatcher.ts（handle。checkFile と reload は別々に文書の処理待ちに並ぶ）
///
/// 抽象化: ファイルの内容は、書き込みごとに変わる版の番号で表す（mtime・size の代わり）。
/// 行インデックスは、作ったときのファイルの版で表す。編集は番号の集合で表す。
/// 最後の確認と rename の間は1つの手順とみなす（OS に「変わっていなければ置き換える」操作が無いため、実装でも残る隙間）。
module largeDocument {
  /// 保存した後のファイルの状態を、置き換える前の一時ファイルから取るか（0.0.6 は false。置き換えた後に stat する）
  const STAMP_FROM_TEMP: bool
  /// 置き換える直前にもう一度、外部で変わっていないか確かめるか（0.0.6 は false）
  const RECHECK_BEFORE_REPLACE: bool
  /// 読み直している間も、当て直す変更を未保存の変更として持つか（0.0.6 は false）
  const KEEP_PENDING: bool
  /// 行インデックスの作成中の Revert で、当てる前の変更も捨てるか（0.0.6 は false）
  const REVERT_PENDING: bool
  /// 変更が無いので読み直すと決めた後、読み直す時点でもう一度確かめるか（0.0.6 は false）
  const RECHECK_DIRTY: bool

  pure val MAX_EDITS = 2
  pure val MAX_WRITES = 4

  type Phase = Ready | Indexing | Copying | Replacing | Stamping
  /// 外部変更の監視（1つずつ処理する）
  type Plan = Idle | ReloadClean | Ask | Reloading

  var file: int
  var writes: int
  var phase: Phase
  var plan: Plan
  /// 行インデックスを作ったファイルの版
  var index: int
  /// 最後に読み込み・保存したと記録しているファイルの版（sourceStamp）
  var stamp: int
  /// EditStack の編集
  var ops: Set[int]
  /// 当てる前の変更（pendingRestore）
  var pendingOps: { active: bool, ops: Set[int] }
  /// reload(keep) が作成の完了後に当て直す変更（関数の中の変数）
  var kept: { active: bool, ops: Set[int] }
  /// 一時ファイルに、ずれた位置の内容を書いたか
  var tempCorrupt: bool
  var edits: int
  // 性質を書くための記録
  /// 利用者の編集のうち、保存も、利用者による破棄もしていないもの
  var unsaved: Set[int]
  var overwroteExternal: bool
  var wroteCorrupt: bool

  pure def noOps: { active: bool, ops: Set[int] } = { active: false, ops: Set() }
  def dirty: bool = or { ops != Set(), pendingOps.active }

  /// 開いた直後。バックアップから開いたときは、作成が終わるまで変更を当てずに持つ
  action init = all {
    nondet restored = Set(true, false).oneOf()
    all {
      phase' = if (restored) Indexing else Ready,
      pendingOps' = if (restored) { active: true, ops: Set(1) } else noOps,
      unsaved' = if (restored) Set(1) else Set(),
      edits' = if (restored) 1 else 0,
    },
    file' = 0, writes' = 0, plan' = Idle, index' = 0, stamp' = 0, ops' = Set(), kept' = noOps,
    tempCorrupt' = false, overwroteExternal' = false, wroteCorrupt' = false,
  }

  action sameFlags = all {
    overwroteExternal' = overwroteExternal, wroteCorrupt' = wroteCorrupt,
  }

  action edit = all {
    phase == Ready, edits < MAX_EDITS,
    ops' = ops.union(Set(edits + 1)), unsaved' = unsaved.union(Set(edits + 1)), edits' = edits + 1,
    file' = file, writes' = writes, phase' = phase, plan' = plan, index' = index, stamp' = stamp,
    pendingOps' = pendingOps, kept' = kept, tempCorrupt' = tempCorrupt,
    sameFlags,
  }

  action externalWrite = all {
    writes < MAX_WRITES,
    file' = writes + 1, writes' = writes + 1,
    phase' = phase, plan' = plan, index' = index, stamp' = stamp, ops' = ops,
    pendingOps' = pendingOps, kept' = kept, tempCorrupt' = tempCorrupt, edits' = edits,
    unsaved' = unsaved,
    sameFlags,
  }

  /// 保存: 外部で変わっていないことを確かめて書き出しを始める
  action saveCheck = all {
    phase == Ready, ops != Set(), file == stamp,
    phase' = Copying,
    file' = file, writes' = writes, plan' = plan, index' = index, stamp' = stamp, ops' = ops,
    pendingOps' = pendingOps, kept' = kept, tempCorrupt' = false, edits' = edits, unsaved' = unsaved,
    sameFlags,
  }
  /// 元の行を、行インデックスの位置で一時ファイルへコピーする
  action saveCopy = all {
    phase == Copying,
    phase' = Replacing, tempCorrupt' = (file != index),
    file' = file, writes' = writes, plan' = plan, index' = index, stamp' = stamp, ops' = ops,
    pendingOps' = pendingOps, kept' = kept, edits' = edits, unsaved' = unsaved,
    sameFlags,
  }
  /// 一時ファイルで置き換える
  action saveReplace = all {
    phase == Replacing, writes < MAX_WRITES,
    if (RECHECK_BEFORE_REPLACE and file != stamp) all {
      phase' = Ready,
      file' = file, writes' = writes, index' = index, stamp' = stamp, ops' = ops, unsaved' = unsaved,
      sameFlags,
    } else all {
      file' = writes + 1, writes' = writes + 1, index' = writes + 1,
      overwroteExternal' = or { overwroteExternal, file != stamp },
      wroteCorrupt' = or { wroteCorrupt, tempCorrupt },
      ops' = Set(), unsaved' = Set(),
      stamp' = if (STAMP_FROM_TEMP) writes + 1 else stamp,
      phase' = if (STAMP_FROM_TEMP) Ready else Stamping,
    },
    plan' = plan, pendingOps' = pendingOps, kept' = kept, tempCorrupt' = false, edits' = edits,
  }
  /// 0.0.6: 置き換えた後にファイルの状態を調べて記録する
  action saveStamp = all {
    phase == Stamping,
    phase' = Ready, stamp' = file,
    file' = file, writes' = writes, plan' = plan, index' = index, ops' = ops,
    pendingOps' = pendingOps, kept' = kept, tempCorrupt' = tempCorrupt, edits' = edits,
    unsaved' = unsaved,
    sameFlags,
  }

  /// 監視: 変わっているか、未保存の変更があるかを調べて、次にすることを決める
  action watcherCheck = all {
    plan == Idle, phase == Ready or phase == Indexing, file != stamp,
    plan' = if (dirty) Ask else ReloadClean,
    file' = file, writes' = writes, phase' = phase, index' = index, stamp' = stamp, ops' = ops,
    pendingOps' = pendingOps, kept' = kept, tempCorrupt' = tempCorrupt, edits' = edits,
    unsaved' = unsaved,
    sameFlags,
  }

  /// restartIndex: 編集の状態を捨てて、今のファイルから行インデックスを作り直す
  action restart(keep: { active: bool, ops: Set[int] }): bool = all {
    phase' = Indexing, index' = file, stamp' = file, ops' = Set(), kept' = keep,
    pendingOps' = if (KEEP_PENDING) keep else noOps,
    file' = file, writes' = writes, tempCorrupt' = tempCorrupt, edits' = edits,
    sameFlags,
  }

  /// 監視: 変更が無いと判断したので、そのまま読み直す
  action watcherReloadClean = all {
    plan == ReloadClean, phase == Ready or phase == Indexing,
    if (RECHECK_DIRTY and dirty) all {
      plan' = Ask,
      phase' = phase, index' = index, stamp' = stamp, ops' = ops, kept' = kept,
      pendingOps' = pendingOps, file' = file, writes' = writes, tempCorrupt' = tempCorrupt,
      edits' = edits,
      sameFlags,
    } else all { plan' = Reloading, restart(noOps) },
    unsaved' = unsaved,
  }
  /// 監視: 利用者が「自分の変更を保持」を選んだ
  action chooseKeep = all {
    plan == Ask, phase == Ready or phase == Indexing,
    plan' = Reloading,
    restart({ active: dirty, ops: ops.union(pendingOps.ops) }),
    unsaved' = unsaved,
  }
  /// 監視: 利用者が「再読み込み（変更を破棄）」を選んだ
  action chooseReload = all {
    plan == Ask, phase == Ready or phase == Indexing,
    plan' = Reloading,
    restart(noOps),
    unsaved' = Set(),
  }

  /// 行インデックスの作成が終わり、持っていた変更を当てる
  action indexDone = all {
    phase == Indexing,
    phase' = Ready, plan' = if (plan == Reloading) Idle else plan,
    val replay = if (KEEP_PENDING or not(kept.active)) pendingOps else kept
    ops' = if (replay.active) replay.ops else Set(),
    pendingOps' = noOps, kept' = noOps,
    file' = file, writes' = writes, index' = index, stamp' = stamp, tempCorrupt' = tempCorrupt,
    edits' = edits, unsaved' = unsaved,
    sameFlags,
  }

  /// VSCode の Revert（利用者が未保存の変更を捨てる）
  action revert = all {
    phase == Ready or phase == Indexing,
    if (file != stamp) restart(noOps)
    else all {
      ops' = Set(),
      pendingOps' = if (REVERT_PENDING) noOps else pendingOps,
      phase' = phase, index' = index, stamp' = stamp, kept' = kept, file' = file,
      writes' = writes, tempCorrupt' = tempCorrupt, edits' = edits,
      sameFlags,
    },
    plan' = plan, unsaved' = Set(),
  }

  action step = any {
    edit, externalWrite, saveCheck, saveCopy, saveReplace, saveStamp,
    watcherCheck, watcherReloadClean, chooseKeep, chooseReload, indexDone, revert,
  }

  /// ファイルが変わっていないと判断したら、行インデックスはそのファイルのもの
  val indexMatchesFile = (phase == Ready and file == stamp) implies index == file
  /// 保存で外部の変更を黙って上書きしない・ずれた位置の内容を書かない
  val savesSafely = and { not(overwroteExternal), not(wroteCorrupt) }
  /// バックアップ（保存の途中には取らない）は、未保存の編集とちょうど同じ
  val backupIsComplete = (phase == Ready or phase == Indexing) implies
    (if (pendingOps.active) pendingOps.ops else ops) == unsaved

  val inv = and { indexMatchesFile, savesSafely, backupIsComplete }
}

module largeDocumentLegacy {
  import largeDocument(
    STAMP_FROM_TEMP = false, RECHECK_BEFORE_REPLACE = false, KEEP_PENDING = false,
    REVERT_PENDING = false, RECHECK_DIRTY = false
  ).*
}
module largeDocumentFixed {
  import largeDocument(
    STAMP_FROM_TEMP = true, RECHECK_BEFORE_REPLACE = true, KEEP_PENDING = true,
    REVERT_PENDING = true, RECHECK_DIRTY = true
  ).*
}
// 5つの修正をそれぞれ1つだけ外すと、反例が見つかる（どれも必要であることを確かめる）
module largeDocumentWithoutStamp {
  import largeDocument(
    STAMP_FROM_TEMP = false, RECHECK_BEFORE_REPLACE = true, KEEP_PENDING = true,
    REVERT_PENDING = true, RECHECK_DIRTY = true
  ).*
}
module largeDocumentWithoutRecheck {
  import largeDocument(
    STAMP_FROM_TEMP = true, RECHECK_BEFORE_REPLACE = false, KEEP_PENDING = true,
    REVERT_PENDING = true, RECHECK_DIRTY = true
  ).*
}
module largeDocumentWithoutKeep {
  import largeDocument(
    STAMP_FROM_TEMP = true, RECHECK_BEFORE_REPLACE = true, KEEP_PENDING = false,
    REVERT_PENDING = true, RECHECK_DIRTY = true
  ).*
}
module largeDocumentWithoutRevert {
  import largeDocument(
    STAMP_FROM_TEMP = true, RECHECK_BEFORE_REPLACE = true, KEEP_PENDING = true,
    REVERT_PENDING = false, RECHECK_DIRTY = true
  ).*
}
module largeDocumentWithoutDirty {
  import largeDocument(
    STAMP_FROM_TEMP = true, RECHECK_BEFORE_REPLACE = true, KEEP_PENDING = true,
    REVERT_PENDING = true, RECHECK_DIRTY = false
  ).*
}
