import { useCallback, useLayoutEffect, useRef } from "react";
import type { CellPosition } from "@/utilities/gridSelection";
import { scrollLeftToReveal } from "@/utilities/scrollReveal";
import type { GridSelection } from "./useCellSelection";

interface UseActiveCellViewOptions {
  selection: GridSelection | null;
  containerRef: React.RefObject<HTMLDivElement | null>;
  scrollToRow: (viewRowIndex: number) => void;
  /** 左側に固定される行番号列の幅 */
  stickyWidth: number;
  getColumnWidth: (columnIndex: number) => number;
}

/** 選択の変化に合わせて、対象のセルを画面内へスクロールし、アクティブセルへフォーカスする */
export const useActiveCellView = ({
  selection,
  containerRef,
  scrollToRow,
  stickyWidth,
  getColumnWidth,
}: UseActiveCellViewOptions) => {
  /** 描画中のセルのフォーカス対象。仮想スクロールで描画していない行は null */
  const findCellButton = useCallback(
    ({ row, col }: CellPosition) =>
      containerRef.current?.querySelector<HTMLElement>(
        `tr[data-view-row-index="${row}"] td[data-col-index="${col}"] div[role="button"]`
      ),
    [containerRef]
  );

  const revealCell = useCallback(
    ({ row, col }: CellPosition) => {
      scrollToRow(row);
      const container = containerRef.current;
      if (!container) return;
      let left = stickyWidth;
      for (let c = 0; c < col; c++) {
        left += getColumnWidth(c);
      }
      const scrollLeft = scrollLeftToReveal(
        { scrollLeft: container.scrollLeft, clientWidth: container.clientWidth, stickyWidth },
        { left, width: getColumnWidth(col) }
      );
      if (scrollLeft !== container.scrollLeft) {
        container.scrollLeft = scrollLeft;
      }
    },
    [containerRef, scrollToRow, stickyWidth, getColumnWidth]
  );

  const focusCell = useCallback(
    (cell: CellPosition) => {
      // スクロールは revealCell で行う（始点へフォーカスしても、終点の表示を保つ）
      findCellButton(cell)?.focus({ preventScroll: true });
    },
    [findCellButton]
  );

  // 選択が変わったときだけ反映する（列幅の変更などではスクロールしない）
  const appliedRef = useRef<GridSelection | null>(null);
  useLayoutEffect(() => {
    if (selection === null || selection === appliedRef.current) return;
    appliedRef.current = selection;
    if (selection.reveals) {
      revealCell(selection[selection.reveals]);
    }
    if (selection.requestsFocus) {
      focusCell(selection.active);
    }
  }, [selection, revealCell, focusCell]);

  return { revealCell, focusCell };
};
