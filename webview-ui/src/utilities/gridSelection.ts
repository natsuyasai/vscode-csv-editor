import type { CellRange } from "./cellRange";

/** 表示位置（ソート・フィルター後の並び）でのセルの位置 */
export interface CellPosition {
  row: number;
  col: number;
}

/** 2つのセルを対角にする矩形 */
export const rangeBetween = (a: CellPosition, b: CellPosition): CellRange => ({
  startRow: Math.min(a.row, b.row),
  endRow: Math.max(a.row, b.row),
  startCol: Math.min(a.col, b.col),
  endCol: Math.max(a.col, b.col),
});

/** 矩形に含まれるセルの数 */
export const rangeArea = (range: CellRange): number =>
  (range.endRow - range.startRow + 1) * (range.endCol - range.startCol + 1);

/** 行数・列数の表に収まる部分。収まる部分が無ければ null */
export const clampRange = (
  range: CellRange,
  rowCount: number,
  columnCount: number
): CellRange | null => {
  if (range.startRow >= rowCount || range.startCol >= columnCount) {
    return null;
  }
  return {
    ...range,
    endRow: Math.min(range.endRow, rowCount - 1),
    endCol: Math.min(range.endCol, columnCount - 1),
  };
};
