import type { CellRange } from "./cellRange";

/**
 * オートフィルの規則（表計算ソフトに合わせた純粋な関数）。
 */

/** フィルで広げる向きと範囲（range は元の範囲を含まない） */
export interface FillTarget {
  /** true は縦（列ごとに続ける）、false は横（行ごとに続ける） */
  vertical: boolean;
  /** true は上・左向き */
  backward: boolean;
  range: CellRange;
}

/** はみ出した量（下・右が正、上・左が負、範囲内は0） */
const overshoot = (position: number, start: number, end: number): number =>
  position > end ? position - end : position < start ? position - start : 0;

/**
 * ドラッグ先のセルから、広げる範囲を決める。縦と横のうち元の範囲から大きくはみ出した向きに広げる
 * （同じなら縦）。元の範囲の中なら null
 */
export function fillTarget(source: CellRange, row: number, col: number): FillTarget | null {
  const rows = overshoot(row, source.startRow, source.endRow);
  const cols = overshoot(col, source.startCol, source.endCol);
  if (rows === 0 && cols === 0) {
    return null;
  }
  if (Math.abs(rows) >= Math.abs(cols)) {
    const backward = rows < 0;
    const range = backward
      ? { ...source, startRow: row, endRow: source.startRow - 1 }
      : { ...source, startRow: source.endRow + 1, endRow: row };
    return { vertical: true, backward, range };
  }
  const backward = cols < 0;
  const range = backward
    ? { ...source, startCol: col, endCol: source.startCol - 1 }
    : { ...source, startCol: source.endCol + 1, endCol: col };
  return { vertical: false, backward, range };
}

/** 元の範囲から step 個（1始まり）離れたセルの値 */
type Series = (step: number) => string;

const isPadded = (digits: string): boolean => digits.length > 1 && digits.startsWith("0");

/** 1つなら single。複数は隣り合う差がすべて同じならその差、そうでなければ null */
function commonDifference(values: readonly bigint[], single: bigint): bigint | null {
  if (values.length === 1) {
    return single;
  }
  const first = values[1] - values[0];
  return values.every((v, i) => i === 0 || v - values[i - 1] === first) ? first : null;
}

const NUMBER_CELL = /^(\s*)([+-]?)(\d+(?:\.\d*)?|\.\d+)(\s*)$/;

interface NumberCell {
  leading: string;
  plus: boolean;
  negative: boolean;
  integer: string;
  fraction: string;
  trailing: string;
}

function parseNumberCell(value: string): NumberCell | null {
  const match = NUMBER_CELL.exec(value);
  if (match === null) {
    return null;
  }
  const [, leading, sign, body, trailing] = match;
  const [integer, fraction = ""] = body.split(".");
  return {
    leading,
    plus: sign === "+",
    negative: sign === "-",
    integer,
    fraction,
    trailing,
  };
}

/** 10^scale 倍した整数を、小数の表記にする。整数部は width 桁までゼロで埋める */
function formatDecimal(scaled: bigint, scale: number, width: number): string {
  const digits = (scaled < 0n ? -scaled : scaled).toString().padStart(scale + 1, "0");
  const point = digits.length - scale;
  const integer = digits.slice(0, point).padStart(width, "0");
  const fraction = scale === 0 ? "" : `.${digits.slice(point)}`;
  return `${scaled < 0n ? "-" : ""}${integer}${fraction}`;
}

/** 数値の連番。1つなら +1、複数は等差のときだけ。浮動小数の誤差を出さないよう整数で計算する */
function numberSeries(source: readonly string[], backward: boolean): Series | null {
  const cells = source.map(parseNumberCell);
  if (!cells.every((cell) => cell !== null)) {
    return null;
  }
  // 大きな範囲で引数の数の上限を超えないよう、Math.max(...配列) は使わない
  const scale = cells.reduce((max, cell) => Math.max(max, cell.fraction.length), 0);
  const values = cells.map((cell) => {
    const scaled = BigInt(cell.integer + cell.fraction.padEnd(scale, "0"));
    return cell.negative ? -scaled : scaled;
  });
  const difference = commonDifference(values, 10n ** BigInt(scale));
  if (difference === null) {
    return null;
  }
  const anchor = backward ? 0 : values.length - 1;
  const { leading, trailing } = cells[anchor];
  const width = cells.reduce(
    (max, cell) => (isPadded(cell.integer) ? Math.max(max, cell.integer.length) : max),
    0
  );
  const sameScale = cells.every((cell) => cell.fraction.length === scale);
  const plus = cells.every((cell) => cell.plus);
  return (step) => {
    const offset = difference * BigInt(backward ? -step : step);
    let text = formatDecimal(values[anchor] + offset, scale, width);
    // 小数の桁数の違う値から続けるときは、末尾の0を付けない
    if (!sameScale && text.includes(".")) {
      text = text.replace(/\.?0+$/, "");
    }
    return `${leading}${plus && !text.startsWith("-") ? "+" : ""}${text}${trailing}`;
  };
}

const DATE_CELL = /^(\d{4})(?:-(\d{2})-(\d{2})|\/(\d{1,2})\/(\d{1,2}))$/;
const DAY_MS = 86_400_000;

interface DateCell {
  /** 1970-01-01 からの日数 */
  day: number;
  separator: "-" | "/";
  padded: boolean;
}

/** 実在する日付の YYYY-MM-DD / YYYY/M/D */
function parseDateCell(value: string): DateCell | null {
  const match = DATE_CELL.exec(value);
  if (match === null) {
    return null;
  }
  const separator = match[2] === undefined ? "/" : "-";
  const month = match[2] ?? match[4];
  const dayOfMonth = match[3] ?? match[5];
  const date = new Date(0);
  date.setUTCFullYear(Number(match[1]), Number(month) - 1, Number(dayOfMonth));
  if (date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(dayOfMonth)) {
    return null;
  }
  return {
    day: date.getTime() / DAY_MS,
    separator,
    padded: separator === "-" || isPadded(month) || isPadded(dayOfMonth),
  };
}

function formatDate(day: number, separator: "-" | "/", padded: boolean): string {
  const date = new Date(day * DAY_MS);
  const pad = (value: number) => String(value).padStart(padded ? 2 : 1, "0");
  const year = String(date.getUTCFullYear()).padStart(4, "0");
  return [year, pad(date.getUTCMonth() + 1), pad(date.getUTCDate())].join(separator);
}

/** 日付の連番。1つなら1日ずつ、複数は同じ書式で日数が等間隔のときだけ */
function dateSeries(source: readonly string[], backward: boolean): Series | null {
  const cells = source.map(parseDateCell);
  if (!cells.every((cell) => cell !== null)) {
    return null;
  }
  const { separator } = cells[0];
  const days = cells.map((cell) => BigInt(cell.day));
  const difference = commonDifference(days, 1n);
  if (difference === null || cells.some((cell) => cell.separator !== separator)) {
    return null;
  }
  const anchor = days[backward ? 0 : days.length - 1];
  const padded = cells.some((cell) => cell.padded);
  return (step) => {
    const day = anchor + difference * BigInt(backward ? -step : step);
    return formatDate(Number(day), separator, padded);
  };
}

const SINGLE_DIGIT_RUN = /^([^0-9]*)([0-9]+)([^0-9]*)$/;

/** 先頭か末尾に数字が1か所ある文字列（item1, 10kg）は、その数字を1ずつ進める */
function numberedTextSeries(source: readonly string[], backward: boolean): Series | null {
  const match = source.length === 1 ? SINGLE_DIGIT_RUN.exec(source[0]) : null;
  if (match === null) {
    return null;
  }
  const [, prefix, digits, suffix] = match;
  if (prefix !== "" && suffix !== "") {
    return null;
  }
  const width = isPadded(digits) ? digits.length : 0;
  return (step) => {
    const next = BigInt(digits) + BigInt(backward ? -step : step);
    // 表計算ソフトと同じく、0より小さくなる分は絶対値にする
    return prefix + formatDecimal(next < 0n ? -next : next, 0, width) + suffix;
  };
}

/** 元の値の並びを繰り返す */
function repeatSeries(source: readonly string[], backward: boolean): Series {
  const { length } = source;
  return (step) => {
    const index = (step - 1) % length;
    return source[backward ? length - 1 - index : index];
  };
}

/**
 * 元の値（表の上→下、左→右の順）から、外側へ count 個の値を作る。戻り値は元の範囲に近い順。
 * - 数値: 1つは +1、複数は等差なら続ける。先頭ゼロの桁数を保つ
 * - 日付（YYYY-MM-DD, YYYY/M/D）: 1つは1日ずつ、複数は等間隔なら続ける。書式を保つ
 * - 1つの「先頭か末尾に数字が1か所ある文字列」: 数字を1ずつ進める
 * - それ以外: 元の並びの繰り返し（1つならコピー）
 * @param backward 上・左向きにフィルする（値は減る向き）
 */
export function fillValues(source: readonly string[], count: number, backward: boolean): string[] {
  const series =
    numberSeries(source, backward) ??
    dateSeries(source, backward) ??
    numberedTextSeries(source, backward) ??
    repeatSeries(source, backward);
  return Array.from({ length: count }, (_, i) => series(i + 1));
}
