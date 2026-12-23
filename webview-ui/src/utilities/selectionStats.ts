import { parseNumber } from "@shared/sort/cellSort";
import type { CellRange } from "./cellRange";

export interface SelectionStats {
  cellCount: number;
  numericCount: number;
  sum: number;
  /** 数値がなければ null */
  average: number | null;
}

/** セルの値を数値として読む。数値とみなす規則はソートと同じにする */
export const parseCellNumber = (text: string): number | null => parseNumber(text.trim());

/** rows は表示中の行（ソート・フィルター後の並び）で、値は "col0" などのキーで持つ */
export function computeSelectionStats(
  rect: CellRange,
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
