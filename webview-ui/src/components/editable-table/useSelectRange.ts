import { useCallback, useEffect, useRef } from "react";
import type { CellRange } from "@/utilities/cellRange";

/**
 * 矩形を選択する。useCellSelection は矩形を直接指定できないため、始点を選択し、
 * 始点を反映した handleShiftClick が渡された次の描画で終点まで広げる。
 */
export const useSelectRange = (
  handleCellMouseDown: (row: number, col: number) => void,
  handleCellMouseUp: () => void,
  handleShiftClick: (row: number, col: number) => void
) => {
  const pendingEndRef = useRef<{ row: number; col: number } | null>(null);

  useEffect(() => {
    const end = pendingEndRef.current;
    if (end === null) return;
    pendingEndRef.current = null;
    handleShiftClick(end.row, end.col);
  }, [handleShiftClick]);

  return useCallback(
    (range: CellRange) => {
      pendingEndRef.current = { row: range.endRow, col: range.endCol };
      handleCellMouseDown(range.startRow, range.startCol);
      handleCellMouseUp();
    },
    [handleCellMouseDown, handleCellMouseUp]
  );
};
