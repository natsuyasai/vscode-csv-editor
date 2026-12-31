import { useCallback, useEffect, useRef } from "react";
import { isInRange, type CellRange } from "@/utilities/cellRange";
import type { GridSelection } from "@/utilities/followSelection";
import {
  enterPosition,
  movePosition,
  tabPosition,
  type GridSize,
} from "@/utilities/gridNavigation";
import { rangeArea, type CellPosition } from "@/utilities/gridSelection";
import { isOutsideTableNavigation } from "@/utilities/keyboardTarget";

/**
 * 編集を確定した後の移動。
 * down / up: Enter / Shift+Enter、next / previous: Tab / Shift+Tab、
 * left / right: 文字の入力で始めた編集中の矢印キー、stay: その場に留まる
 */
export type AfterEditMove = "down" | "up" | "next" | "previous" | "left" | "right" | "stay";

interface UseGridNavigationOptions {
  size: GridSize;
  selection: GridSelection | null;
  selectionRange: CellRange | null;
  /** 1画面に表示している行数（PageUp / PageDown で移る行数） */
  getPageRows: () => number;
  isEmptyCell: (position: CellPosition) => boolean;
  isSearchOpen: boolean;
  select: (cell: CellPosition) => void;
  extendTo: (cell: CellPosition) => void;
  moveActive: (cell: CellPosition) => void;
  selectAll: (rowCount: number, columnCount: number) => void;
  collapseToActive: () => void;
}

const VERTICAL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown"]);

const singleRange = ({ row, col }: CellPosition): CellRange => ({
  startRow: row,
  endRow: row,
  startCol: col,
  endCol: col,
});

/**
 * 表計算ソフトと同じキー操作での移動と範囲選択。
 * 矢印・Home/End・PageUp/PageDown（Ctrl/Cmd で端へ、Shift で範囲を広げる）、Tab、Enter、Ctrl/Cmd+A、Escape
 */
export const useGridNavigation = (options: UseGridNavigationOptions) => {
  // リスナーは一度だけ登録し、常に最新の状態を参照する
  const optionsRef = useRef(options);
  // Tab で進み始めた列。Tab で移った先のセル(at)にいる間だけ有効で、Enter でその列の次の行へ戻る
  const tabOriginRef = useRef<{ col: number; at: CellPosition } | null>(null);
  useEffect(() => {
    optionsRef.current = options;
    // 矢印キーやクリックで別のセルへ移ったら忘れる（後で同じセルに戻ってきても使わない）
    const origin = tabOriginRef.current;
    const active = options.selection?.active;
    if (origin && (active?.row !== origin.at.row || active.col !== origin.at.col)) {
      tabOriginRef.current = null;
    }
  });
  const tabOriginAt = (from: CellPosition) => {
    const origin = tabOriginRef.current;
    return origin && origin.at.row === from.row && origin.at.col === from.col ? origin : null;
  };

  const moveByTab = useCallback((from: CellPosition, backward: boolean): boolean => {
    const { size, selectionRange, select, moveActive } = optionsRef.current;
    const range =
      selectionRange && isInRange(selectionRange, from.row, from.col)
        ? selectionRange
        : singleRange(from);
    const next = tabPosition(from, range, backward, size);
    if (next === null) return false;
    if (rangeArea(range) > 1) {
      tabOriginRef.current = null;
      moveActive(next);
    } else {
      tabOriginRef.current = { col: tabOriginAt(from)?.col ?? from.col, at: next };
      select(next);
    }
    return true;
  }, []);

  /** Enter / Shift+Enter の移動（表計算ソフトと同じ）。範囲の中は縦に巡回し、Tab の後は始めた列へ戻る */
  const moveByEnter = useCallback((from: CellPosition, backward: boolean) => {
    const { size, selectionRange, select, moveActive } = optionsRef.current;
    const range =
      selectionRange && isInRange(selectionRange, from.row, from.col)
        ? selectionRange
        : singleRange(from);
    const origin = tabOriginAt(from);
    tabOriginRef.current = null;
    const next = enterPosition(from, range, backward, size);
    if (rangeArea(range) > 1) {
      moveActive(next);
    } else if (!backward && origin && next.row !== from.row) {
      select({ row: next.row, col: origin.col });
    } else {
      select(next);
    }
  }, []);

  /** セルの編集を確定した後の移動。移動先が無い場合も、そのセルを選択した状態にする */
  const moveAfterEdit = useCallback(
    (from: CellPosition, move: AfterEditMove) => {
      const { size, select } = optionsRef.current;
      if (move === "down" || move === "up") {
        moveByEnter(from, move === "up");
      } else if (move === "left" || move === "right") {
        const col = from.col + (move === "left" ? -1 : 1);
        select({ row: from.row, col: Math.min(Math.max(col, 0), size.columnCount - 1) });
      } else if (move === "stay" || !moveByTab(from, move === "previous")) {
        select(from);
      }
    },
    [moveByTab, moveByEnter]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const {
        size,
        selection,
        selectionRange,
        getPageRows,
        isEmptyCell,
        isSearchOpen,
        select,
        extendTo,
        selectAll,
        collapseToActive,
      } = optionsRef.current;
      // 入力欄・ダイアログ・ツールバーなどの中では、その部品の操作を優先する
      if (e.defaultPrevented || e.altKey || isOutsideTableNavigation(e)) return;
      if (size.rowCount === 0 || size.columnCount === 0) return;
      const mod = e.ctrlKey || e.metaKey;

      if (e.key === "Escape") {
        // 検索が開いている間の Escape は、検索を閉じる操作に使う
        if (!isSearchOpen && selectionRange !== null && rangeArea(selectionRange) > 1) {
          e.preventDefault();
          collapseToActive();
        }
        return;
      }
      if (mod && !e.shiftKey && e.key.toLowerCase() === "a") {
        e.preventDefault();
        selectAll(size.rowCount, size.columnCount);
        return;
      }
      if (e.key === "Enter") {
        // 表の中のセルにいるときだけ、編集を始めずに下（Shift で上）へ移る。列見出しの Enter は見出しが扱う
        const isInTable = e.target instanceof Element && e.target.closest("tbody") !== null;
        if (!mod && isInTable && selection) {
          e.preventDefault();
          moveByEnter(selection.active, e.shiftKey);
        }
        return;
      }
      if (e.key === "Tab") {
        // 表の中にいるときだけ扱う。表の端では標準の動作（表の外への移動）にする
        const isInTable = e.target instanceof Element && e.target.closest("tbody") !== null;
        if (!mod && isInTable && selection && moveByTab(selection.active, e.shiftKey)) {
          e.preventDefault();
        }
        return;
      }

      const isExtending = e.shiftKey && selection !== null;
      const vertical = VERTICAL_KEYS.has(e.key);
      // 範囲を広げるときは終点から動かす。端への移動は、アクティブセルの列(行)の値で判断する
      const { focus, active } = selection ?? {
        focus: { row: 0, col: 0 },
        active: { row: 0, col: 0 },
      };
      let origin = active;
      if (isExtending) {
        origin = vertical
          ? { row: focus.row, col: active.col }
          : { row: active.row, col: focus.col };
      }
      const target = movePosition(e.key, origin, mod, {
        size,
        pageRows: getPageRows(),
        isEmpty: isEmptyCell,
      });
      if (target === null) return;
      e.preventDefault();

      if (!isExtending) {
        select(target);
      } else if (mod && (e.key === "Home" || e.key === "End")) {
        extendTo(target);
      } else {
        // 動かした向き以外は、終点の行(列)を保つ
        extendTo(
          vertical ? { row: target.row, col: focus.col } : { row: focus.row, col: target.col }
        );
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [moveByTab, moveByEnter]);

  return { moveAfterEdit };
};
