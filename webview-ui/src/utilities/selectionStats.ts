/** 選択範囲（表示位置の矩形。端の行・列を含む） */
export interface SelectionRect {
  startRow: number;
  endRow: number;
  startCol: number;
  endCol: number;
}

export interface SelectionStats {
  cellCount: number;
  numericCount: number;
  sum: number;
  /** 数値がなければ null */
  average: number | null;
}

/**
 * 選択中のセルのキー("行-列")を囲む矩形。
 * Math.min(...配列) の展開は大きな選択で引数の数の上限を超えるため、ループで求める
 */
export function toSelectionRect(selectedCells: ReadonlySet<string>): SelectionRect | null {
  if (selectedCells.size === 0) {
    return null;
  }
  const rect = { startRow: Infinity, endRow: -Infinity, startCol: Infinity, endCol: -Infinity };
  for (const key of selectedCells) {
    const separator = key.indexOf("-");
    const row = Number(key.slice(0, separator));
    const col = Number(key.slice(separator + 1));
    rect.startRow = Math.min(rect.startRow, row);
    rect.endRow = Math.max(rect.endRow, row);
    rect.startCol = Math.min(rect.startCol, col);
    rect.endCol = Math.max(rect.endCol, col);
  }
  return rect;
}

/** 整数・小数・指数表記と、3桁区切りのカンマを数値とみなす */
const NUMBER_PATTERN = /^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

export function parseCellNumber(text: string): number | null {
  const trimmed = text.trim();
  if (!NUMBER_PATTERN.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed.replaceAll(",", ""));
  return Number.isFinite(value) ? value : null;
}

/** rows は表示中の行（ソート・フィルター後の並び）で、値は "col0" などのキーで持つ */
export function computeSelectionStats(
  rect: SelectionRect,
  rows: ReadonlyArray<Record<string, string>>
): SelectionStats {
  const endRow = Math.min(rect.endRow, rows.length - 1);
  const columnKeys: string[] = [];
  for (let col = rect.startCol; col <= rect.endCol; col++) {
    columnKeys.push(`col${col}`);
  }

  let cellCount = 0;
  let numericCount = 0;
  let sum = 0;
  for (let row = rect.startRow; row <= endRow; row++) {
    for (const key of columnKeys) {
      cellCount++;
      const value = parseCellNumber(rows[row][key] ?? "");
      if (value !== null) {
        numericCount++;
        sum += value;
      }
    }
  }
  return { cellCount, numericCount, sum, average: numericCount === 0 ? null : sum / numericCount };
}

/** 浮動小数点の誤差を丸めて、3桁区切りで表示する */
export function formatStatNumber(value: number): string {
  return Number(value.toPrecision(15)).toLocaleString("en-US", { maximumFractionDigits: 10 });
}
