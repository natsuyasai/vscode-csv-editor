/**
 * ソートの比較規則（通常モードと大容量モードで共通。npm パッケージに依存しない純粋な関数）。
 *
 * セルごとに種類を決め、行数には依存しない（表計算ソフトに合わせる）:
 * - 昇順は 数値 → 文字列 → 空、降順は 文字列 → 数値 → 空。空（空白だけを含む）は昇順でも降順でも末尾
 * - 数値: 前後の空白を除いて、符号・小数・指数・3桁区切りのカンマを持つ有限の数（`-1,234.5` など）。
 *   `Infinity`・`NaN`・`0x10`・`1,2` は文字列
 * - 文字列: 大文字小文字を区別しない自然順（数字の並びは数として比べる。`item2` < `item10`）
 * - 比較が同じセルは元の順（呼び出し側の安定ソート）
 *
 * `compareCellValues` は値を直接比べる。多数の行を並べるときは、行ごとに1回 `sortKey` を作り
 * `compareSortKeys` で比べる（結果は同じ）。
 */

export type SortDirection = "asc" | "desc";

const NUMBER = /^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const DIGIT_RUNS = /[0-9]+/g;

const isDigit = (code: number): boolean => code >= 48 && code <= 57;

/** 前後の空白を除いた値が数値ならその数、そうでなければ null */
export function parseNumber(trimmed: string): number | null {
  if (!NUMBER.test(trimmed)) {
    return null;
  }
  const number = Number(trimmed.replaceAll(",", ""));
  return Number.isFinite(number) ? number : null;
}

function digitsEnd(value: string, start: number): number {
  let end = start;
  while (end < value.length && isDigit(value.charCodeAt(end))) {
    end++;
  }
  return end;
}

function skipZeros(value: string, start: number, end: number): number {
  let position = start;
  while (position < end && value.charCodeAt(position) === 48) {
    position++;
  }
  return position;
}

/**
 * 自然順の比較。数字の並びは数として（桁数を丸めずに）、それ以外は1文字ずつ比べる。
 * 数字の並びと数字でない文字は文字コードで比べる（記号 < 数字 < 英字）
 */
function compareNatural(a: string, b: string): number {
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const codeA = a.charCodeAt(i);
    const codeB = b.charCodeAt(j);
    if (isDigit(codeA) && isDigit(codeB)) {
      const endA = digitsEnd(a, i);
      const endB = digitsEnd(b, j);
      let p = skipZeros(a, i, endA);
      let q = skipZeros(b, j, endB);
      if (endA - p !== endB - q) {
        return endA - p < endB - q ? -1 : 1;
      }
      for (; p < endA; p++, q++) {
        if (a.charCodeAt(p) !== b.charCodeAt(q)) {
          return a.charCodeAt(p) < b.charCodeAt(q) ? -1 : 1;
        }
      }
      i = endA;
      j = endB;
      continue;
    }
    if (codeA !== codeB) {
      return codeA < codeB ? -1 : 1;
    }
    i++;
    j++;
  }
  return (i < a.length ? 1 : 0) - (j < b.length ? 1 : 0);
}

/** 空でない値どうしの昇順の比較 */
function compareFilled(a: string, b: string, trimmedA: string, trimmedB: string): number {
  const numberA = parseNumber(trimmedA);
  const numberB = parseNumber(trimmedB);
  if (numberA !== null) {
    if (numberB === null) {
      return -1;
    }
    return numberA < numberB ? -1 : numberA > numberB ? 1 : 0;
  }
  if (numberB !== null) {
    return 1;
  }
  return compareNatural(a.toLowerCase(), b.toLowerCase());
}

/** direction の順に並べるときの比較（負なら a が前） */
export function compareCellValues(a: string, b: string, direction: SortDirection): number {
  const trimmedA = a.trim();
  const trimmedB = b.trim();
  if (trimmedA === "" || trimmedB === "") {
    return (trimmedA === "" ? 1 : 0) - (trimmedB === "" ? 1 : 0);
  }
  const order = compareFilled(a, b, trimmedA, trimmedB);
  // 0 - order は、同じ値のときに -0 にしないため
  return direction === "asc" ? order : 0 - order;
}

/* ここからキー。キーの先頭の1文字が種類で、数値 < 文字列 < 空 の順に並ぶ */
const TAG_NUMBER = "\u0001";
const TAG_TEXT = "\u0002";
const EMPTY_KEY = "\u0003";

const numberView = new DataView(new ArrayBuffer(8));

/**
 * 有限の数を、大小が文字列の大小と一致する4文字に符号化する。
 * IEEE 754 のビット列は、負の数は全ビットを反転し、それ以外は符号ビットを立てると、符号なし整数として数の順になる
 */
function encodeNumber(value: number): string {
  // -0 は 0 と同じキーにする
  numberView.setFloat64(0, value === 0 ? 0 : value);
  const negative = value < 0;
  const mask = negative ? 0xffff : 0;
  return String.fromCharCode(
    numberView.getUint16(0) ^ (negative ? 0xffff : 0x8000),
    numberView.getUint16(2) ^ mask,
    numberView.getUint16(4) ^ mask,
    numberView.getUint16(6) ^ mask
  );
}

/**
 * 数字の並びを「"0" + 先頭の0を除いた桁数 + 数字」にする。
 * 先頭の "0" により数字でない文字との大小が文字コードと同じになり、桁数により数の大小の順になる
 */
function encodeDigits(run: string): string {
  const digits = run.slice(skipZeros(run, 0, run.length));
  const length = digits.length;
  const encodedLength =
    length < 0xffff
      ? String.fromCharCode(length)
      : String.fromCharCode(0xffff, length >>> 16, length & 0xffff);
  return "0" + encodedLength + digits;
}

/** 比較用のキー。`compareSortKeys` で比べると `compareCellValues` と同じ結果になる */
export function sortKey(value: string): string {
  const trimmed = value.trim();
  if (trimmed === "") {
    return EMPTY_KEY;
  }
  const number = parseNumber(trimmed);
  if (number !== null) {
    return TAG_NUMBER + encodeNumber(number);
  }
  return TAG_TEXT + value.toLowerCase().replace(DIGIT_RUNS, encodeDigits);
}

/** sortKey で作ったキーの、direction の順に並べるときの比較 */
export function compareSortKeys(a: string, b: string, direction: SortDirection): number {
  if (a === b) {
    return 0;
  }
  if (a === EMPTY_KEY) {
    return 1;
  }
  if (b === EMPTY_KEY) {
    return -1;
  }
  return a < b === (direction === "asc") ? -1 : 1;
}
