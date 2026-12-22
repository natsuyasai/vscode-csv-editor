import { useCallback, useEffect, useRef, useState } from "react";
import { HEADER_ROW, type CellPosition, type GridBounds } from "./cellNavigation";
import { selectionRange, wholeRange } from "./largeSelection";

/**
 * 選択の形。
 * - cells: 起点と選択中のセルを対角とする矩形
 * - all: 表全体（Ctrl+A）。選択中のセルは動かさない
 */
export type SelectionKind = "cells" | "all";

/**
 * 大容量モードの表の選択の状態と操作。
 * 通常モードの useCellSelection は CSV 配列と TanStack に依存するため使わず、
 * 起点（anchor）と選択中のセル（focusedCell）の2点で持つ矩形（largeSelection.ts）にする。
 * 通常モードと同じく、ドラッグ・Shift+クリック・Shift+矢印キーで選択中のセルだけを動かして範囲を広げ、
 * それ以外の選択（クリック・矢印キー・Tab・検索のジャンプなど）は起点も同じセルにする。範囲はデータ行だけ。
 * 範囲はセルの集合を作らず始点と終点だけで表すので、全体を選択しても行は読まない
 */
export function useLargeSelection(bounds: GridBounds) {
  const [focusedCell, setFocusedCell] = useState<CellPosition | null>(null);
  const [anchor, setAnchor] = useState<CellPosition | null>(null);
  const [kind, setKind] = useState<SelectionKind>("cells");
  // 範囲を広げるときに、描画を待たずに起点を参照する
  const anchorRef = useRef<CellPosition | null>(null);
  /** ドラッグで範囲を選択している途中か（マウスを離すと終わる） */
  const draggingRef = useRef(false);
  /** 次の描画で選択中のセルへフォーカスを移すか */
  const focusRequestRef = useRef(false);

  /** 起点 from と選択中のセル to の範囲を選択する（to にフォーカスを移す） */
  const selectRange = useCallback((from: CellPosition, to: CellPosition, focus = true) => {
    anchorRef.current = from;
    setAnchor(from);
    setKind("cells");
    setFocusedCell(to);
    if (focus) {
      focusRequestRef.current = true;
    }
  }, []);

  /**
   * cell を選択する。extend なら起点を残して範囲を広げる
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

  const selectAll = useCallback(() => setKind("all"), []);

  // ドラッグはどこでマウスを離しても終える
  useEffect(() => {
    const stop = () => {
      draggingRef.current = false;
    };
    document.addEventListener("mouseup", stop);
    return () => document.removeEventListener("mouseup", stop);
  }, []);

  /** セルの mousedown。Shift を押していれば範囲を広げ、そうでなければそのセルからドラッグで選択を始める */
  const pressCell = (e: React.MouseEvent, cell: CellPosition) => {
    if (e.shiftKey) {
      // ブラウザの文字列の選択を始めない
      e.preventDefault();
      select(cell, true, true);
      return;
    }
    select(cell);
    draggingRef.current = e.button === 0 && cell.row !== HEADER_ROW;
  };

  /** ドラッグ中にセルへ入ったら、そのセルまで範囲を広げる */
  const enterCell = (cell: CellPosition) => {
    if (draggingRef.current) {
      select(cell, true, true);
    }
  };

  return {
    focusedCell,
    setFocusedCell,
    anchor,
    /** 選択している範囲（データ行だけ。表の大きさには収めていない） */
    selection: kind === "all" ? wholeRange(bounds) : selectionRange(anchor, focusedCell),
    focusRequestRef,
    select,
    selectRange,
    selectAll,
    pressCell,
    enterCell,
  };
}

export type LargeSelection = ReturnType<typeof useLargeSelection>;
