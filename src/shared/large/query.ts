import { parseRow } from "../csv/rowCodec";

import { compareSortKeys, type SortDirection } from "../sort/cellSort";

/**
 * 大容量モードの検索・ソート・フィルタの一致規則と並べ替え（vscode API・npm パッケージに依存しない純粋な関数）。
 *
 * 通常モード（webview の EditableTable と useTableSearch）と同じ規則にする:
 * - ソート: 比較の規則は通常モードと共通の ../sort/cellSort.ts。行ごとに sortKey を1回作り、sortOrder で並べる
 * - フィルタ: TanStack Table の既定の "auto"（文字列なので `includesString`）。小文字にした部分一致で、
 *   前後の空白は除かない。空の条件は解除（`autoRemove`）。複数列の条件は AND
 * - 検索: 前後の空白を除いて小文字にした部分一致。行優先（行ごとに左の列から）で、末尾まで行ったら先頭に折り返す。
 *   空なら何もしない
 * 無いセル（列数の足りない行）は空文字として扱う（通常モードは列数を揃えて空文字で埋める）。
 */

export type { SortDirection };

export type SearchDirection = "forward" | "backward";

export interface FilterCondition {
  column: number;
  text: string;
}

const cellAt = (row: readonly string[], column: number): string => row[column] ?? "";

/** cellSort の sortKey で作ったキーの順に並べた位置（安定。同じ順位は元の順） */
export function sortOrder(keys: readonly string[], direction: SortDirection): number[] {
  const order = Array.from({ length: keys.length }, (_, i) => i);
  order.sort((i, j) => compareSortKeys(keys[i], keys[j], direction) || i - j);
  return order;
}

/** フィルタ条件を比較用にする（空の条件を除き、文字列を小文字にする） */
export function normalizeFilters(filters: readonly FilterCondition[]): FilterCondition[] {
  return filters
    .filter((f) => f.text !== "")
    .map((f) => ({ column: f.column, text: f.text.toLowerCase() }));
}

/** normalizeFilters した条件にすべて合うか */
export function rowMatchesFilters(
  row: readonly string[],
  normalized: readonly FilterCondition[]
): boolean {
  return normalized.every((f) => cellAt(row, f.column).toLowerCase().includes(f.text));
}

/** 検索語を比較用にする（前後の空白を除いて小文字）。空なら null（検索しない） */
export function normalizeSearchQuery(query: string): string | null {
  const trimmed = query.trim();
  return trimmed === "" ? null : trimmed.toLowerCase();
}

/**
 * 行の中で needle（normalizeSearchQuery 済み）を含むセルの列を、方向に向かって探す。
 * afterCol を渡すとその列より先（forward は右、backward は左）から、渡さなければ行の端から探す。無ければ -1
 */
export function findInRow(
  row: readonly string[],
  needle: string,
  direction: SearchDirection,
  afterCol?: number
): number {
  if (direction === "forward") {
    for (let c = afterCol === undefined ? 0 : afterCol + 1; c < row.length; c++) {
      if (row[c].toLowerCase().includes(needle)) {
        return c;
      }
    }
  } else {
    for (
      let c = Math.min(row.length - 1, afterCol === undefined ? Infinity : afterCol - 1);
      c >= 0;
      c--
    ) {
      if (row[c].toLowerCase().includes(needle)) {
        return c;
      }
    }
  }
  return -1;
}

/**
 * 行の中で、開始セル（from, fromCol）を一周して戻ってきたときに見る残りの部分（fromCol を含むそれより手前）で探す。
 * forward は [0, fromCol]、backward は [fromCol, 末尾]。無ければ -1
 */
export function findInRowWrapped(
  row: readonly string[],
  needle: string,
  direction: SearchDirection,
  fromCol: number
): number {
  if (direction === "forward") {
    for (let c = 0; c <= Math.min(fromCol, row.length - 1); c++) {
      if (row[c].toLowerCase().includes(needle)) {
        return c;
      }
    }
  } else {
    for (let c = row.length - 1; c >= fromCol; c--) {
      if (row[c].toLowerCase().includes(needle)) {
        return c;
      }
    }
  }
  return -1;
}

export interface SearchMatch {
  row: number;
  col: number;
}

/**
 * 並び rows の中で needle を探す（参照実装。ワーカーは同じ順で読みながら探す）。
 * fromCol を渡すと開始セル (from, fromCol) の次から、渡さなければ行 from の端（forward は左端、backward は右端）
 * から方向に向かって探し、端まで行ったら反対の端に折り返して一周する（開始セル自身は最後に見る）。
 */
export function searchRows(
  rows: readonly (readonly string[])[],
  needle: string,
  from: number,
  fromCol: number | undefined,
  direction: SearchDirection
): SearchMatch | null {
  const n = rows.length;
  if (n === 0) {
    return null;
  }
  const step = direction === "forward" ? 1 : -1;
  for (let k = 0; k < n; k++) {
    const row = (((from + step * k) % n) + n) % n;
    const col = findInRow(rows[row], needle, direction, k === 0 ? fromCol : undefined);
    if (col >= 0) {
      return { row, col };
    }
  }
  if (fromCol !== undefined) {
    const col = findInRowWrapped(rows[from], needle, direction, fromCol);
    if (col >= 0) {
      return { row: from, col };
    }
  }
  return null;
}

/**
 * 1行のテキストをパースする（parseRow と同じ結果）。クォート・改行を含まない行は split で速く分ける。
 * パースできない行は、生テキストを1セルに入れる（FileRowReader と同じ）。
 */
export function parseRecord(text: string, delimiter = ","): string[] {
  if (!text.includes('"') && !text.includes("\n") && !text.includes("\r")) {
    return text.split(delimiter);
  }
  try {
    return parseRow(text, { delimiter });
  } catch {
    return [text];
  }
}
