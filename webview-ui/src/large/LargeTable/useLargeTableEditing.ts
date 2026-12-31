import { MAX_RANGE_CELLS, type LargeOp } from "@message/largeMessages";
import { useCallback, useEffect, useRef, useState } from "react";
import { useContextMenu } from "../../hooks/useContextMenu";
import { isImeInputStart } from "../../utilities/ime";
import type { RowSource } from "../rowSource/RowSource";
import { HEADER_ROW, moveCell, navigateCell, type CellPosition } from "./cellNavigation";
import type { CommitMove } from "./LargeCellEditor";
import { deleteRowOp, insertRowOp, setCellOp, setHeaderOp } from "./largeEditOps";
import { insertRowsLimitMessage } from "./largeLimits";
import { extendCell, isInRange, rangeCellCount } from "./largeSelection";
import { isTextEntry } from "./textEntry";
import type { LargeSelection } from "./useLargeSelection";

/** 編集中のセル（row が HEADER_ROW ならヘッダー） */
export interface EditingCell extends CellPosition {
  /** 編集を始めたときの行のハンドル（データ行のみ） */
  handle?: number;
  /** 編集を始めたときの行の内容（データ行のみ。確定時に行が取り直されていても置き換え元に使う） */
  snapshot?: string[];
  /** 編集を始めたときの RowSource の revision（handle の体系。確定時の applyOps に添える） */
  revision?: number;
  original: string;
  value: string;
  /** 文字の入力で始めた編集（入力モード）なら true。矢印キーで確定して移る */
  entry?: boolean;
}

export interface UseLargeTableEditingOptions {
  source: RowSource;
  /** 選択の状態（useLargeSelection） */
  cursor: LargeSelection;
  /** false なら編集・挿入・削除をしない（選択の移動はできる） */
  editable: boolean;
  /** 挿入する行の負のハンドルを採番する */
  allocateHandle: () => number;
  /** PageUp / PageDown で移る行数（表示している行数） */
  pageRows: number;
  /** 選択している範囲をまとめて空にする（useLargeRangeActions）。できなければ false */
  clearSelection: () => boolean;
  /** 表示位置 [startRow, endRow) の行をまとめて削除する（useLargeRangeActions） */
  deleteRows: (startRow: number, endRow: number, col: number) => void;
  /** 表の上に出す案内（上限を超えた挿入など） */
  onNotice?: (message: string | null) => void;
}

const isSameCell = (a: CellPosition, b: CellPosition) => a.row === b.row && a.col === b.col;

/** 行のメニューを開いた位置（itemIdx は行の表示位置） */
export interface RowMenuPosition {
  itemIdx: number;
  top: number;
  left: number;
}

/** 行のメニュー・ショートカットの操作（RowContextMenu の value と同じ） */
export type RowAction = "insertRowAbove" | "insertRowBelow" | "deleteRow";

const isRowAction = (value: string): value is RowAction =>
  value === "insertRowAbove" || value === "insertRowBelow" || value === "deleteRow";

const ROW_SHORTCUTS: Record<string, RowAction> = {
  i: "insertRowAbove",
  b: "insertRowBelow",
  d: "deleteRow",
};

/**
 * 大容量モードの表の編集・行の挿入/削除の状態と操作、キー操作。
 * 通常モードの EditableCell は CSV 配列（string[][]）と TanStack に依存するため使わず、
 * ハンドルを指定した LargeOp の送信だけを持つ。選択の状態は useLargeSelection.ts
 * - 選択・編集中の位置は表示位置。確定時に RowSource からハンドルを引いて LargeOp を作る
 * - 入力中の値はここで持つため、行が表示範囲から外れて編集欄が消えても失われない
 * - Ctrl / Cmd を伴うキーは、移動・全選択（handleNavigationKey）と行の挿入・削除のショートカット
 *   （Ctrl+Shift+I/B/D）以外は処理しない（Ctrl+Z / Ctrl+Y / Ctrl+S は VSCode の Undo/Redo・保存に委ねる）
 */
export function useLargeTableEditing({
  source,
  cursor,
  editable,
  allocateHandle,
  pageRows,
  clearSelection,
  deleteRows,
  onNotice,
}: UseLargeTableEditingOptions) {
  const { focusedCell, setFocusedCell, focusRequestRef, select, selectAll, extendTo } = cursor;
  const [editing, setEditingState] = useState<EditingCell | null>(null);
  // 確定・キャンセルが同じ編集に2回働かないよう（Enter の後のフォーカス喪失など）同期的に参照する
  const editingRef = useRef<EditingCell | null>(null);
  const rowMenu = useContextMenu<RowMenuPosition>();

  const setEditing = useCallback((next: EditingCell | null) => {
    editingRef.current = next;
    setEditingState(next);
  }, []);

  const colCount = () => source.header.length;
  const bounds = () => ({ rowCount: source.rowCount, colCount: colCount() });

  /** 選択中のセルへフォーカスを移してよければ true を返し、要求を消す */
  const takeFocusRequest = useCallback(() => {
    if (!focusRequestRef.current || editingRef.current) {
      return false;
    }
    focusRequestRef.current = false;
    return true;
  }, [focusRequestRef]);

  const apply = (ops: LargeOp[], revision?: number) => {
    source.applyOps?.(ops, revision);
  };

  /** その時点の値（ヘッダーは列名、データ行は未取得なら undefined） */
  const currentValue = (cell: CellPosition): string | undefined =>
    cell.row === HEADER_ROW ? (source.header[cell.col] ?? "") : source.getRow(cell.row)?.[cell.col];

  /**
   * cell の値を value にする op を送る。
   * base（編集を始めたときの状態）があれば、そのときのハンドルの行を置き換える。
   * 行が取り直されて同じハンドルなら最新の行を、別の行に変わっていれば編集を始めたときの行を元にする。
   * 編集を始めた後に revision が変わっていたら（保存でハンドルが振り直されたかもしれない）、
   * 同じハンドルでも別の行のことがあるので、編集を始めたときの行を元にし、そのときの revision を添えて送る
   */
  const sendValue = (cell: CellPosition, value: string, base?: EditingCell) => {
    if (cell.row === HEADER_ROW) {
      apply([setHeaderOp(source.header, cell.col, value)]);
      return;
    }
    const handle = base?.handle ?? source.getHandle(cell.row);
    const sameRevision = base?.handle === undefined || base.revision === source.revision;
    const latest =
      sameRevision && source.getHandle(cell.row) === handle ? source.getRow(cell.row) : undefined;
    const row = latest ?? base?.snapshot;
    if (handle !== undefined && row !== undefined) {
      apply(
        [setCellOp(row, handle, cell.col, value, colCount())],
        base?.handle === undefined ? undefined : base.revision
      );
    }
  };

  /**
   * Tab で進み始めた列（Excel と同じく、Tab の後の Enter はその列の次の行へ戻る）。
   * at は Tab で最後に移った先で、選択がそこから動いていたら使わない
   */
  const tabOriginRef = useRef<{ col: number; at: CellPosition } | null>(null);
  // クリックや矢印キーで別のセルへ移ったら忘れる（後で同じセルに戻ってきても使わない）
  useEffect(() => {
    const origin = tabOriginRef.current;
    if (origin && !(focusedCell && isSameCell(origin.at, focusedCell))) {
      tabOriginRef.current = null;
    }
  }, [focusedCell]);

  /** Tab / Shift+Tab の移動先（Tab を始めた列を覚える） */
  const tabTarget = (from: CellPosition, backward: boolean): CellPosition => {
    const to = moveCell(from, "Tab", backward, bounds()) ?? from;
    const origin = tabOriginRef.current;
    tabOriginRef.current = {
      col: origin && isSameCell(origin.at, from) ? origin.col : from.col,
      at: to,
    };
    return to;
  };

  /** Enter / Shift+Enter の移動先（データ行の中で上下へ。先頭行から列名へは移らない） */
  const enterTarget = (from: CellPosition, backward: boolean): CellPosition => {
    const origin = tabOriginRef.current;
    tabOriginRef.current = null;
    if (from.row === HEADER_ROW) {
      return from;
    }
    const lastRow = Math.max(0, bounds().rowCount - 1);
    const row = Math.min(lastRow, Math.max(0, from.row + (backward ? -1 : 1)));
    if (row === from.row) {
      // 端の行では動かない（Tab を始めた列へも戻らない。通常モードと同じ）
      return from;
    }
    const col = !backward && origin && isSameCell(origin.at, from) ? origin.col : from.col;
    return { row, col };
  };

  const startEditing = (cell: CellPosition, initial?: string) => {
    const entry = initial !== undefined;
    if (!editable) {
      return;
    }
    // 固定した行番号列の裏や表示領域の外にかかったセル（マウスで選んだものを含む）は、見える位置にする
    cursor.revealColumnRef.current = true;
    if (cell.row === HEADER_ROW) {
      const original = source.header[cell.col] ?? "";
      setEditing({ ...cell, original, value: initial ?? original });
    } else {
      const row = source.getRow(cell.row);
      const handle = source.getHandle(cell.row);
      if (row === undefined || handle === undefined) {
        return;
      }
      const original = row[cell.col] ?? "";
      setEditing({
        ...cell,
        handle,
        snapshot: row,
        revision: source.revision,
        original,
        value: initial ?? original,
        entry,
      });
    }
    // 選択中のセルのままでも、見える位置までのスクロール（選択の変化で行う）をさせる
    setFocusedCell({ row: cell.row, col: cell.col });
  };

  const changeEditingValue = (value: string) => {
    const current = editingRef.current;
    if (current) {
      setEditing({ ...current, value });
    }
  };

  /** 編集を確定する。move が "blur" ならフォーカスを奪わない（ユーザーが別の場所を選んだ） */
  const finishEditing = (move: CommitMove | "blur") => {
    const current = editingRef.current;
    if (!current) {
      return;
    }
    setEditing(null);
    if (current.value !== current.original) {
      sendValue(current, current.value, current);
    }
    const from = { row: current.row, col: current.col };
    switch (move) {
      case "blur":
        // フォーカスはユーザーが選んだ先（クリックしたセルや表の外）に任せる
        focusRequestRef.current = false;
        return;
      case "down":
      case "up":
        select(enterTarget(from, move === "up"));
        return;
      case "next":
      case "prev":
        select(tabTarget(from, move === "prev"));
        return;
      case "left":
      case "right":
        tabOriginRef.current = null;
        select(
          moveCell(from, move === "left" ? "ArrowLeft" : "ArrowRight", false, bounds()) ?? from
        );
        return;
      case "stay":
        select(from);
        return;
    }
  };

  const cancelEditing = () => {
    const current = editingRef.current;
    if (!current) {
      return;
    }
    setEditing(null);
    select({ row: current.row, col: current.col });
  };

  // 編集できなくなったら（インデックス作成の開始など）編集中の内容は捨てる
  useEffect(() => {
    if (!editable && editingRef.current) {
      setEditing(null);
    }
  }, [editable, setEditing]);

  /**
   * row を含んで複数の行を選択していれば、その範囲。列の全体を選択しているときは行の選択とみなさない
   * （全行が対象になってしまうため）
   */
  const selectedRows = (row: number) => {
    const range = cursor.selection;
    return cursor.kind !== "columns" &&
      range &&
      range.endRow - range.startRow > 1 &&
      row >= range.startRow &&
      row < range.endRow
      ? range
      : null;
  };

  const runRowAction = (action: RowAction, row: number) => {
    if (!editable) {
      return;
    }
    const col = focusedCell?.col ?? 0;
    if (action === "deleteRow") {
      const range = selectedRows(row);
      if (range) {
        deleteRows(range.startRow, range.endRow, col);
        return;
      }
      const op = deleteRowOp(source, row);
      if (!op) {
        return;
      }
      apply([op]);
      const rowCount = source.rowCount;
      select(rowCount === 0 ? { row: HEADER_ROW, col } : { row: Math.min(row, rowCount - 1), col });
      return;
    }
    // 複数の行を選択していれば、通常モードと同じく選択した行数の空行を、選択の上・下に挿入する
    const where = action === "insertRowAbove" ? "above" : "below";
    const range = selectedRows(row);
    const count = range ? range.endRow - range.startRow : 1;
    const cells = count * colCount();
    if (cells > MAX_RANGE_CELLS) {
      onNotice?.(insertRowsLimitMessage(cells));
      return;
    }
    const anchor = range ? (where === "above" ? range.startRow : range.endRow - 1) : row;
    const handles = Array.from({ length: count }, () => allocateHandle());
    const op = insertRowOp(source, anchor, where, handles, colCount());
    if (!op) {
      return;
    }
    apply([op]);
    select({ row: where === "above" ? anchor : anchor + 1, col });
  };

  /** メニューを開いた行を含む選択の行数（メニューの項目に出す。複数行の選択でなければ 1） */
  const menuRow = rowMenu.contextMenuProps?.itemIdx;
  const menuRange = menuRow === undefined ? null : selectedRows(menuRow);
  const rowMenuCount = menuRange ? menuRange.endRow - menuRange.startRow : 1;

  const handleRowShortcut = (e: React.KeyboardEvent, cell: CellPosition) => {
    // Excel と同じ Ctrl + +（Shift 付き・テンキー・= のどれでも）で上に行を挿入、Ctrl + - で行を削除する。
    // ほかは Ctrl+Shift+I / B / D
    const action: RowAction | undefined =
      e.key === "+" || e.key === "="
        ? "insertRowAbove"
        : e.key === "-" && !e.shiftKey
          ? "deleteRow"
          : e.shiftKey
            ? ROW_SHORTCUTS[e.key.toLowerCase()]
            : undefined;
    if (!editable || e.altKey || cell.row === HEADER_ROW || !action) {
      return;
    }
    e.preventDefault();
    runRowAction(action, cell.row);
  };

  /** Shift+矢印で範囲を広げる先（列の全体を選択しているときは、ヘッダーの上で左右に動かす） */
  const shiftArrowTarget = (cell: CellPosition, key: string) =>
    cursor.kind === "columns" && key.startsWith("Arrow")
      ? moveCell(cell, key, false, bounds())
      : extendCell(cell, key, bounds());

  /** 選択の移動・全選択のキーを処理したら true */
  const handleNavigationKey = (e: React.KeyboardEvent, cell: CellPosition): boolean => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.shiftKey && e.key.toLowerCase() === "a") {
      e.preventDefault();
      selectAll();
      return true;
    }
    const target =
      navigateCell(cell, e.key, { mod, pageRows }, bounds()) ??
      (e.shiftKey && !mod ? shiftArrowTarget(cell, e.key) : null);
    if (!target) {
      return false;
    }
    e.preventDefault();
    if (e.shiftKey) {
      extendTo(target);
    } else {
      select(target);
    }
    return true;
  };

  /** 表（grid）の keydown。編集欄のキーは編集欄が処理する */
  const handleGridKeyDown = (e: React.KeyboardEvent) => {
    const cell = focusedCell;
    if (editingRef.current || !cell || isTextEntry(e.target)) {
      return;
    }
    if (e.altKey || handleNavigationKey(e, cell)) {
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      handleRowShortcut(e, cell);
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      select(tabTarget(cell, e.shiftKey));
      return;
    }
    const moved = moveCell(cell, e.key, e.shiftKey, bounds());
    if (moved) {
      e.preventDefault();
      tabOriginRef.current = null;
      select(moved);
      return;
    }
    if (e.key === "Enter" && cell.row !== HEADER_ROW) {
      // Excel と同じく、Enter は編集を始めずに下へ（Shift+Enter は上へ）移る。編集は F2 か文字の入力で始める
      e.preventDefault();
      select(enterTarget(cell, e.shiftKey));
      return;
    }
    if (!editable) {
      return;
    }
    if (isImeInputStart(e)) {
      // IME の変換を編集欄へ引き継ぐため、既定の動作は止めない
      startEditing(cell, "");
      return;
    }
    switch (e.key) {
      case "Enter":
      case "F2":
        e.preventDefault();
        startEditing(cell);
        return;
      case "Backspace":
        e.preventDefault();
        startEditing(cell, "");
        return;
      case "Delete": {
        e.preventDefault();
        // 列の全体を選択しているときは、1行でも列名ではなく値を消す
        const range = cursor.selection;
        if (cursor.kind === "columns" || (range && rangeCellCount(range) > 1)) {
          clearSelection();
          return;
        }
        const value = currentValue(cell);
        if (value !== undefined && value !== "") {
          sendValue(cell, "");
        }
        return;
      }
    }
    if (e.key.length === 1 && !e.repeat) {
      e.preventDefault();
      startEditing(cell, e.key);
    }
  };

  /** 行番号・セルの右クリックで行のメニューを開く（選択の中で開いたら選択を変えない） */
  const openRowMenu = (e: React.MouseEvent, row: number, col?: number) => {
    if (!editable || source.getHandle(row) === undefined) {
      return;
    }
    e.preventDefault();
    if (col === undefined) {
      // 行番号: 行を含む複数行の選択は残し、それ以外はその行を選択する
      if (!selectedRows(row)) {
        cursor.selectRows(row, row);
      }
    } else if (!isInRange(cursor.selection, row, col)) {
      select({ row, col });
    }
    rowMenu.setContextMenuProps({ itemIdx: row, top: e.clientY, left: e.clientX });
  };

  const selectRowMenu = (value: string) => {
    const row = rowMenu.contextMenuProps?.itemIdx;
    if (row !== undefined && isRowAction(value)) {
      runRowAction(value, row);
    }
  };

  const closeRowMenu = () => {
    rowMenu.setContextMenuProps(null);
  };

  return {
    editing,
    takeFocusRequest,
    startEditing,
    changeEditingValue,
    finishEditing,
    cancelEditing,
    handleGridKeyDown,
    openRowMenu,
    rowMenu: {
      isOpen: rowMenu.isContextMenuOpen,
      props: rowMenu.contextMenuProps,
      ref: rowMenu.menuRef,
      select: selectRowMenu,
      close: closeRowMenu,
      count: rowMenuCount,
    },
  };
}
