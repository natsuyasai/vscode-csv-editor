/// 通常モードの同期（webview ⇔ 拡張機能 ⇔ TextDocument）
///
/// 写している実装:
/// - webview: webview-ui/src/App.tsx（pendingOpsRef / flushPendingOps / updateCSVFromExtension / updateCSVArray）、
///            webview-ui/src/hooks/useCellSelection.ts（handlePaste。クリップボードの読み取りを待つ）
/// - 拡張機能: src/editor/csvEditorProvider.ts（epoch / ownVersion / editDiscarded / applyOps / saveAfterQueuedEdits）
///
/// 抽象化: 表の内容は「変更の番号の集合」で表す。1〜 は利用者の編集、101〜 は外部の変更。
/// 編集の差分（RowOp）は、直前の内容との差（足した番号・消えた番号）にあたる。
module normalSync {
  /// webview が捨てる未送信の編集を、古いエポックのまま拡張機能へ知らせるか（0.0.6 は false）
  const REPORT_DISCARD: bool
  /// 古いエポックの編集を受け取ったときに全文を送り直すか（0.0.6 は true）
  const RESEND_ON_STALE: bool
  /// 適用が拒否されたとき、始めてから全文を送っていなければだけ送り直すか（0.0.6 は false。常に送り直す）
  const RESEND_ONCE: bool
  /// 適用が拒否されたとき全文を送り直すか（実装は常に true。false はモデルの検査力を確かめる変異）
  const RESYNC_ON_REJECT: bool
  /// 貼り付けを、クリップボードを読み終えた時点の表に対して行うか（0.0.6 は false）
  const PASTE_ON_LATEST: bool

  pure val MAX_EDITS = 2
  pure val MAX_EXTERNAL = 2

  type Content = Set[int]
  type Op = { add: Set[int], remove: Set[int] }
  type ToExt = Ops({ epoch: int, ops: List[Op] }) | Save({ made: int })
  type Snapshot = { epoch: int, content: Content }

  // 拡張機能・文書
  var doc: Content
  var version: int
  var epoch: int
  /// 適用中の編集（applyEdit の待ち）。version は始めたときの文書の版
  var applying: { active: bool, ops: List[Op], version: int, epoch: int }
  var editDiscarded: bool
  // webview
  var web: Content
  var webEpoch: int
  var pending: List[Op]
  /// 読み取りを待っている貼り付け。始めたときの表と、表が作り直されたかの目印
  var paste: { active: bool, seen: Content, epoch: int }
  // 通信路（順序を保つ）
  var toExt: List[ToExt]
  var toWeb: List[Snapshot]
  // 性質を書くための記録（実装には無い）
  var edits: int
  var externals: int
  /// 適用されなかった編集
  var lost: Set[int]
  /// 適用されなかったことを拡張機能が知っている編集
  var known: Set[int]
  /// 最新の外部変更まで見えている表で行い、その後に外部変更が起きていない編集
  var fresh: Set[int]
  /// 保存を求める前の編集に、知られていない取りこぼしがあるのに、警告なしで保存したことがあるか
  var silentSave: bool

  pure def ids(ops: List[Op]): Set[int] =
    ops.foldl(Set(), (acc, o) => acc.union(o.add)).filter(i => i < 100)
  pure def applyOps(content: Content, ops: List[Op]): Content =
    ops.foldl(content, (acc, o) => acc.exclude(o.remove).union(o.add))
  pure def nothing: { active: bool, ops: List[Op], version: int, epoch: int } =
    { active: false, ops: [], version: 0, epoch: 0 }
  def externalIds: Set[int] = 101.to(100 + externals)

  action init = all {
    doc' = Set(), version' = 0, epoch' = 1, applying' = nothing, editDiscarded' = false,
    web' = Set(), webEpoch' = 1, pending' = [], paste' = { active: false, seen: Set(), epoch: 0 },
    toExt' = [], toWeb' = [],
    edits' = 0, externals' = 0, lost' = Set(), known' = Set(), fresh' = Set(), silentSave' = false,
  }

  action extUnchanged = all {
    doc' = doc, version' = version, epoch' = epoch, applying' = applying,
    editDiscarded' = editDiscarded, toWeb' = toWeb, externals' = externals,
    known' = known, silentSave' = silentSave,
  }

  /// webview の内容を table にする編集（updateCSVArray: 直前の内容との差を操作にする）
  action writeTable(table: Content): bool = all {
    web' = table,
    pending' = pending.append({ add: table.exclude(web), remove: web.exclude(table) }),
  }

  action userEdit = all {
    edits < MAX_EDITS,
    edits' = edits + 1,
    writeTable(web.union(Set(edits + 1))),
    fresh' = if (externalIds.subseteq(web)) fresh.union(Set(edits + 1)) else fresh,
    webEpoch' = webEpoch, paste' = paste, toExt' = toExt, lost' = lost,
    extUnchanged,
  }

  action pasteStart = all {
    not(paste.active), edits < MAX_EDITS,
    paste' = { active: true, seen: web, epoch: webEpoch },
    edits' = edits, web' = web, pending' = pending, webEpoch' = webEpoch, toExt' = toExt,
    lost' = lost, fresh' = fresh,
    extUnchanged,
  }

  action pasteFinish = all {
    paste.active,
    paste' = { active: false, seen: Set(), epoch: 0 },
    // 表が作り直されていたら（エポックが変わっていたら）貼り付けない。同じ表なら最新の内容に貼り付ける
    if (PASTE_ON_LATEST and paste.epoch != webEpoch) all {
      web' = web, pending' = pending, edits' = edits, fresh' = fresh,
    } else all {
      edits < MAX_EDITS,
      edits' = edits + 1,
      writeTable((if (PASTE_ON_LATEST) web else paste.seen).union(Set(edits + 1))),
      fresh' = if (externalIds.subseteq(web)) fresh.union(Set(edits + 1)) else fresh,
    },
    webEpoch' = webEpoch, toExt' = toExt, lost' = lost,
    extUnchanged,
  }

  /// 未送信の操作を送る（最初の1件はすぐ、続きはデバウンスの後）
  action flush = all {
    pending.length() > 0,
    toExt' = toExt.append(Ops({ epoch: webEpoch, ops: pending })),
    pending' = [],
    web' = web, webEpoch' = webEpoch, paste' = paste, edits' = edits, lost' = lost, fresh' = fresh,
    extUnchanged,
  }

  /// 保存: 未送信の操作を送ってから save を送る
  action requestSave = all {
    toExt.length() < 3,
    toExt' = (if (pending.length() > 0)
        toExt.append(Ops({ epoch: webEpoch, ops: pending })) else toExt).append(Save({ made: edits })),
    pending' = [],
    web' = web, webEpoch' = webEpoch, paste' = paste, edits' = edits, lost' = lost, fresh' = fresh,
    extUnchanged,
  }

  /// 全文が届いた。表を作り直し、未送信の操作は捨てる
  action webReceive = all {
    toWeb.length() > 0,
    val snapshot = toWeb.head()
    all {
      web' = snapshot.content, webEpoch' = snapshot.epoch, toWeb' = toWeb.tail(),
      pending' = [],
      lost' = lost.union(ids(pending)),
      toExt' = if (REPORT_DISCARD and pending.length() > 0)
          toExt.append(Ops({ epoch: webEpoch, ops: pending })) else toExt,
    },
    paste' = paste, edits' = edits, fresh' = fresh,
    doc' = doc, version' = version, epoch' = epoch, applying' = applying,
    editDiscarded' = editDiscarded, externals' = externals, known' = known, silentSave' = silentSave,
  }

  /// ほかのエディタなどで文書が変わった（onDidChangeTextDocument）。
  /// 適用中の自分の編集の版（ownVersion）と同じ版なら、自分の編集と見なして送らない
  action externalChange = all {
    externals < MAX_EXTERNAL,
    val changed = doc.union(Set(101 + externals))
    val suppressed = applying.active and version + 1 == applying.version + 1
    all {
      doc' = changed, version' = version + 1, externals' = externals + 1,
      epoch' = if (suppressed) epoch else epoch + 1,
      toWeb' = if (suppressed) toWeb else toWeb.append({ epoch: epoch + 1, content: changed }),
    },
    fresh' = Set(),
    applying' = applying, editDiscarded' = editDiscarded, known' = known, silentSave' = silentSave,
    web' = web, webEpoch' = webEpoch, pending' = pending, paste' = paste, toExt' = toExt,
    edits' = edits, lost' = lost,
  }

  /// 拡張機能が次のメッセージを処理する（enqueue で直列化される）
  action extReceive = all {
    not(applying.active), toExt.length() > 0,
    toExt' = toExt.tail(),
    match toExt.head() {
      | Ops(m) =>
        if (m.epoch != epoch) all {
          editDiscarded' = true,
          lost' = lost.union(ids(m.ops)), known' = known.union(ids(m.ops)),
          epoch' = if (RESEND_ON_STALE) epoch + 1 else epoch,
          toWeb' = if (RESEND_ON_STALE) toWeb.append({ epoch: epoch + 1, content: doc }) else toWeb,
          applying' = applying, silentSave' = silentSave,
        } else all {
          editDiscarded' = false,
          applying' = { active: true, ops: m.ops, version: version, epoch: epoch },
          lost' = lost, known' = known, epoch' = epoch, toWeb' = toWeb, silentSave' = silentSave,
        }
      | Save(m) => all {
          editDiscarded' = false,
          silentSave' = or {
            silentSave,
            not(editDiscarded) and lost.exclude(known).exists(i => i <= m.made),
          },
          applying' = applying, lost' = lost, known' = known, epoch' = epoch, toWeb' = toWeb,
        }
    },
    doc' = doc, version' = version, externals' = externals,
    web' = web, webEpoch' = webEpoch, pending' = pending, paste' = paste, edits' = edits, fresh' = fresh,
  }

  /// applyEdit の結果。始めた後に文書が変わっていれば拒否される
  action applyFinish = all {
    applying.active,
    applying' = nothing,
    if (version == applying.version) all {
      doc' = applyOps(doc, applying.ops), version' = version + 1,
      editDiscarded' = editDiscarded, lost' = lost, known' = known, epoch' = epoch, toWeb' = toWeb,
    } else all {
      doc' = doc, version' = version, editDiscarded' = true,
      lost' = lost.union(ids(applying.ops)), known' = known.union(ids(applying.ops)),
      val sent = or { not(RESYNC_ON_REJECT), RESEND_ONCE and epoch != applying.epoch }
      all {
        epoch' = if (sent) epoch else epoch + 1,
        toWeb' = if (sent) toWeb else toWeb.append({ epoch: epoch + 1, content: doc }),
      },
    },
    externals' = externals, silentSave' = silentSave, toExt' = toExt,
    web' = web, webEpoch' = webEpoch, pending' = pending, paste' = paste, edits' = edits, fresh' = fresh,
  }

  action step = any {
    userEdit, pasteStart, pasteFinish, flush, requestSave, webReceive,
    externalChange, extReceive, applyFinish,
  }

  // ---- 性質 ----

  def quiet = and {
    toExt.length() == 0, toWeb.length() == 0, pending.length() == 0, not(applying.active),
  }
  /// 通信が落ち着いたら、表と文書は同じ内容になる
  val converges = quiet implies and { web == doc, webEpoch == epoch }
  /// webview の編集が外部の変更を消さない
  val keepsExternal = externalIds.subseteq(doc)
  /// 適用されなかった編集があることを知らずに保存しない
  val noSilentLoss = not(silentSave)
  /// 最新の表で行い、その後に外部変更が無い編集は捨てられない
  val keepsFreshEdits = lost.intersect(fresh) == Set()

  val inv = and { converges, keepsExternal, noSilentLoss, keepsFreshEdits }
}

/// 0.0.6 の実装。性質ごとに反例が見つかることを確かめる
module normalSyncLegacy {
  import normalSync(
    REPORT_DISCARD = false, RESEND_ON_STALE = true, RESEND_ONCE = false,
    RESYNC_ON_REJECT = true, PASTE_ON_LATEST = false
  ).*
}

/// 直した後の実装
module normalSyncFixed {
  import normalSync(
    REPORT_DISCARD = true, RESEND_ON_STALE = false, RESEND_ONCE = true,
    RESYNC_ON_REJECT = true, PASTE_ON_LATEST = true
  ).*
}

/// わざと壊した実装（拒否されても全文を送り直さない）。converges の反例が見つかることを確かめる
module normalSyncMutant {
  import normalSync(
    REPORT_DISCARD = true, RESEND_ON_STALE = false, RESEND_ONCE = true,
    RESYNC_ON_REJECT = false, PASTE_ON_LATEST = true
  ).*
}
