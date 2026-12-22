/** 表示位置（ソート・フィルター後の並び）で表した矩形。端を含む */
export interface CellRange {
  startRow: number;
  endRow: number;
  startCol: number;
  endCol: number;
}

/**
 * 選択状態（"行-列" の集合）とフォーカス中のセルから、選択範囲の矩形を作る。
 * 選択が無ければフォーカス中のセル1つ。どちらも無ければ null
 */
export function toSelectionRange(
  selectedCells: ReadonlySet<string>,
  focusedCell: { row: number; col: number } | null
): CellRange | null {
  let range: CellRange | null = null;
  for (const key of selectedCells) {
    const [row, col] = key.split("-").map(Number);
    const cell = { startRow: row, endRow: row, startCol: col, endCol: col };
    range = range === null ? cell : unionRange(range, cell);
  }
  if (range !== null || focusedCell === null) {
    return range;
  }
  const { row, col } = focusedCell;
  return { startRow: row, endRow: row, startCol: col, endCol: col };
}

export function isInRange(range: CellRange, row: number, col: number): boolean {
  return (
    row >= range.startRow && row <= range.endRow && col >= range.startCol && col <= range.endCol
  );
}

/** 両方を含む最小の矩形 */
export function unionRange(a: CellRange, b: CellRange): CellRange {
  return {
    startRow: Math.min(a.startRow, b.startRow),
    endRow: Math.max(a.endRow, b.endRow),
    startCol: Math.min(a.startCol, b.startCol),
    endCol: Math.max(a.endCol, b.endCol),
  };
}
