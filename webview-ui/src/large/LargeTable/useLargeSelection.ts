import { useCallback, useEffect, useRef, useState } from "react";
import { HEADER_ROW, type CellPosition, type GridBounds } from "./cellNavigation";
import { isInRange, rowsRange, columnsRange, selectionRange, wholeRange } from "./largeSelection";
import { isTextEntry } from "./textEntry";

/**
 * 選択の形。
 * - cells: 起点と選択中のセルを対角とする矩形
 * - rows: 起点の行から選択中のセルの行まで（行番号のクリック）。選択中のセルは先頭の列
 * - columns: 起点の列から選択中の列まで（列ヘッダーのクリック）。選択中のセルはヘッダー
 * - all: 表全体（Ctrl+A）。選択中のセルは動かさない
 */
export type SelectionKind = "cells" | "rows" | "columns" | "all";

/** 編集中なら確定する（編集欄のフォーカスを外すと確定する） */
const commitEditing = () => {
  const active = document.activeElement;
  if (active instanceof HTMLElement && isTextEntry(active)) {
    active.blur();
  }
};

/**
 * 大容量モードの表の選択の状態と操作。
 * 通常モードの useCellSelection は CSV 配列と TanStack に依存するため使わず、
 * 起点（anchor）と選択中のセル（focusedCell）の2点と、選択の形で持つ（largeSelection.ts）。
 * 表計算と同じく、ドラッグ・Shift+クリック・Shift+移動キーで選択中のセルだけを動かして範囲を広げ、
 * それ以外の選択（クリック・移動キー・Tab・検索のジャンプなど）は起点も同じセルにする。範囲はデータ行だけ。
 * 範囲はセルの集合を作らず始点と終点だけで表すので、全体を選択しても行は読まない
 */
export function useLargeSelection(bounds: GridBounds) {
  const [focusedCell, setFocusedCell] = useState<CellPosition | null>(null);
  const [anchor, setAnchor] = useState<CellPosition | null>(null);
  const [kind, setKind] = useState<SelectionKind>("cells");
  // 範囲を広げるときに、描画を待たずに起点と形を参照する
  const anchorRef = useRef<CellPosition | null>(null);
  const kindRef = useRef<SelectionKind>("cells");
  /** ドラッグで範囲を選択している途中か（マウスを離すと終わる） */
  const draggingRef = useRef(false);
  /** 次の描画で選択中のセルへフォーカスを移すか */
  const focusRequestRef = useRef(false);
  /**
   * 選択中のセルの列が見えるように横にスクロールするか。
   * マウスでの選択（押した場所が動かないようにする）と、行の全体の選択（行番号の位置から動かさない）ではしない
   */
  const revealColumnRef = useRef(true);

  const changeSelection = useCallback(
    (next: SelectionKind, from: CellPosition, to: CellPosition, focus: boolean) => {
      anchorRef.current = from;
      kindRef.current = next;
      revealColumnRef.current = next !== "rows";
      setAnchor(from);
      setKind(next);
      setFocusedCell(to);
      if (focus) {
        focusRequestRef.current = true;
      }
    },
    []
  );

  /** 起点 from と選択中のセル to の範囲を選択する（to にフォーカスを移す） */
  const selectRange = useCallback(
    (from: CellPosition, to: CellPosition, focus = true) =>
      changeSelection("cells", from, to, focus),
    [changeSelection]
  );

  /** 行 fromRow から toRow までを行全体で選択する */
  const selectRows = useCallback(
    (fromRow: number, toRow: number) =>
      changeSelection("rows", { row: fromRow, col: 0 }, { row: toRow, col: 0 }, true),
    [changeSelection]
  );

  /** 列 fromCol から toCol までを列全体で選択する（ヘッダーにフォーカスを移す） */
  const selectColumns = useCallback(
    (fromCol: number, toCol: number) =>
      changeSelection("columns", { row: 0, col: fromCol }, { row: HEADER_ROW, col: toCol }, true),
    [changeSelection]
  );

  const selectAll = useCallback(() => {
    kindRef.current = "all";
    setKind("all");
  }, []);

  /**
   * cell を選択する。extend なら起点を残して矩形の範囲を広げる
   * （起点・cell のどちらかがヘッダーなら広げず、cell だけを選択する）
   */
  const select = useCallback(
    (cell: CellPosition, focus = true, extend = false) => {
      const from = anchorRef.current;
      const canExtend =
        extend && from !== null && from.row !== HEADER_ROW && cell.row !== HEADER_ROW;
      selectRange(canExtend ? from : cell, cell, focus);
    },
    [selectRange]
  );

  /** キーで cell まで範囲を広げる。行・列の全体を選択しているときは、その形のまま広げる */
  const extendTo = (cell: CellPosition) => {
    const from = anchorRef.current;
    if (kindRef.current === "columns" && from) {
      selectColumns(from.col, cell.col);
    } else if (kindRef.current === "rows" && from) {
      if (cell.row !== HEADER_ROW) {
        selectRows(from.row, cell.row);
      }
    } else {
      select(cell, true, true);
    }
  };

  const selection =
    kind === "all"
      ? wholeRange(bounds)
      : kind === "rows"
        ? rowsRange(anchor, focusedCell, bounds)
        : kind === "columns"
          ? columnsRange(anchor, focusedCell, bounds)
          : selectionRange(anchor, focusedCell);

  const isDragging = () => draggingRef.current;

  // ドラッグはどこでマウスを離しても終える
  useEffect(() => {
    const stop = () => {
      draggingRef.current = false;
    };
    document.addEventListener("mouseup", stop);
    return () => document.removeEventListener("mouseup", stop);
  }, []);

  /**
   * セルの mousedown。右ボタンで選択の中を押したら選択を変えない（メニューの対象にする）。
   * Shift を押していれば範囲を広げ、そうでなければそのセルからドラッグで選択を始める
   */
  const pressCell = (e: React.MouseEvent, cell: CellPosition) => {
    if (e.button === 2 && isInRange(selection, cell.row, cell.col)) {
      return;
    }
    if (e.shiftKey) {
      // ブラウザの文字列の選択を始めない
      e.preventDefault();
      commitEditing();
      select(cell, true, true);
    } else {
      select(cell);
      draggingRef.current = e.button === 0;
    }
    revealColumnRef.current = false;
  };

  /** 行番号の mousedown。行全体を選択し、Shift を押していれば起点の行から広げる */
  const pressRowHeader = (e: React.MouseEvent, row: number) => {
    if (e.button !== 0) {
      return;
    }
    // 行番号はフォーカスを持たないので、既定の動作（表へのフォーカスの移動）を止めて自分で確定・移動する
    e.preventDefault();
    commitEditing();
    const from = anchorRef.current;
    selectRows(e.shiftKey && from && from.row !== HEADER_ROW ? from.row : row, row);
  };

  /** 列ヘッダーの mousedown。列全体を選択し、Shift を押していれば起点の列から広げる */
  const pressColumnHeader = (e: React.MouseEvent, col: number) => {
    if (e.button !== 0) {
      return;
    }
    if (e.shiftKey) {
      e.preventDefault();
      commitEditing();
    }
    selectColumns(e.shiftKey ? (anchorRef.current?.col ?? col) : col, col);
    revealColumnRef.current = false;
  };

  /** ドラッグ中にセルへ入ったら、そのセルまで範囲を広げる */
  const enterCell = (cell: CellPosition) => {
    if (draggingRef.current) {
      select(cell, true, true);
      revealColumnRef.current = false;
    }
  };

  return {
    focusedCell,
    setFocusedCell,
    anchor,
    kind,
    /** 選択している範囲（データ行だけ。表の大きさには収めていない） */
    selection,
    focusRequestRef,
    revealColumnRef,
    select,
    selectRange,
    selectRows,
    selectColumns,
    selectAll,
    extendTo,
    pressCell,
    pressRowHeader,
    pressColumnHeader,
    enterCell,
    isDragging,
  };
}

export type LargeSelection = ReturnType<typeof useLargeSelection>;
