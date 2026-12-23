import { ROW_ID_KEY, ROW_IDX_KEY } from "@/types";

/**
 * 表の検索・置換の純粋ロジック。位置はすべて呼び出し側が渡した行の並びで数える
 */
export interface SearchOptions {
  caseSensitive: boolean;
  wholeCell: boolean;
}

export const DEFAULT_SEARCH_OPTIONS: SearchOptions = { caseSensitive: false, wholeCell: false };

export interface SearchPosition {
  rowIdx: number;
  colIdx: number;
}

export interface CellReplacement extends SearchPosition {
  value: string;
}

/**
 * 大文字小文字の違いを無視して比べるための変換。
 * 語末のシグマ(ς)は前後の文字で結果が変わるため σ に揃え、1文字ずつの変換と同じ結果にする
 */
const foldCase = (text: string): string => {
  const lower = text.toLowerCase();
  return lower.includes("ς") ? lower.replaceAll("ς", "σ") : lower;
};

/** 小文字化で長さが変わる場合に、変換後の文字の区切り位置を元の位置へ対応させる */
const originalOffsets = (value: string): Map<number, number> => {
  const offsets = new Map([[0, 0]]);
  let original = 0;
  let folded = 0;
  for (const char of value) {
    original += char.length;
    folded += foldCase(char).length;
    offsets.set(folded, original);
  }
  return offsets;
};

/** value の中で検索語に一致する範囲 [開始, 終了) を前から順に返す。検索語は正規表現として扱わない */
export function findRanges(
  value: string,
  query: string,
  { caseSensitive, wholeCell }: SearchOptions
): Array<[number, number]> {
  if (query === "") {
    return [];
  }
  const haystack = caseSensitive ? value : foldCase(value);
  const needle = caseSensitive ? query : foldCase(query);
  if (wholeCell) {
    return haystack === needle ? [[0, value.length]] : [];
  }
  let at = haystack.indexOf(needle);
  if (at === -1) {
    return [];
  }
  const offsets = haystack.length === value.length ? null : originalOffsets(value);
  const ranges: Array<[number, number]> = [];
  while (at !== -1) {
    const start = offsets ? offsets.get(at) : at;
    const end = offsets ? offsets.get(at + needle.length) : at + needle.length;
    // 1文字が複数文字へ変換された途中から始まる（終わる）一致は、置き換えられないため数えない
    const isAligned = start !== undefined && end !== undefined;
    if (isAligned) {
      ranges.push([start, end]);
    }
    at = haystack.indexOf(needle, at + (isAligned ? needle.length : 1));
  }
  return ranges;
}

/** 一致した箇所を置換文字列（そのままの文字列）に置き換える */
export function replaceInValue(
  value: string,
  query: string,
  replacement: string,
  options: SearchOptions
): string {
  let result = "";
  let copied = 0;
  findRanges(value, query, options).forEach(([start, end]) => {
    result += value.slice(copied, start) + replacement;
    copied = end;
  });
  return result + value.slice(copied);
}

const cellText = (cell: unknown): string | null =>
  typeof cell === "string" || typeof cell === "number" ? String(cell) : null;

/**
 * 一致するセルの位置を行・列の順で返す
 * @param columnCount - 表示している列数。指定すると、それより後ろの列は対象にしない
 */
export function findMatches(
  rows: ReadonlyArray<Record<string, unknown>>,
  query: string,
  options: SearchOptions,
  columnCount = Number.POSITIVE_INFINITY
): SearchPosition[] {
  if (query === "") {
    return [];
  }
  const matches: SearchPosition[] = [];
  rows.forEach((row, rowIdx) => {
    Object.keys(row).forEach((key) => {
      if (key === ROW_IDX_KEY || key === ROW_ID_KEY) {
        return;
      }
      const colIdx = parseInt(key.replace("col", ""));
      const text = cellText(row[key]);
      if (colIdx < columnCount && text !== null && findRanges(text, query, options).length > 0) {
        matches.push({ rowIdx, colIdx });
      }
    });
  });
  return matches;
}

/** 一致したセルのうち、値が変わるものを置換後の値で返す */
export function buildReplacements(
  rows: ReadonlyArray<Record<string, unknown>>,
  matches: readonly SearchPosition[],
  query: string,
  replacement: string,
  options: SearchOptions
): CellReplacement[] {
  return matches.flatMap(({ rowIdx, colIdx }) => {
    const current = cellText(rows[rowIdx]?.[`col${colIdx}`]);
    if (current === null) {
      return [];
    }
    const value = replaceInValue(current, query, replacement, options);
    return value === current ? [] : [{ rowIdx, colIdx, value }];
  });
}

const comparePosition = (a: SearchPosition, b: SearchPosition): number =>
  a.rowIdx - b.rowIdx || a.colIdx - b.colIdx;

// 以下の matches は行・列の順に並んでいること（findMatches の戻り値）。一致が無ければ -1 を返す

/** position 以降の最初の一致。無ければ先頭に戻る */
export function indexAtOrAfter(
  matches: readonly SearchPosition[],
  position: SearchPosition
): number {
  if (matches.length === 0) {
    return -1;
  }
  return Math.max(
    matches.findIndex((match) => comparePosition(match, position) >= 0),
    0
  );
}

/** position より後の最初の一致。無ければ先頭に戻る */
export function indexAfter(matches: readonly SearchPosition[], position: SearchPosition): number {
  if (matches.length === 0) {
    return -1;
  }
  return Math.max(
    matches.findIndex((match) => comparePosition(match, position) > 0),
    0
  );
}

/** position より前の最後の一致。無ければ末尾に回る */
export function indexBefore(matches: readonly SearchPosition[], position: SearchPosition): number {
  const count = matches.filter((match) => comparePosition(match, position) < 0).length;
  return (count === 0 ? matches.length : count) - 1;
}
