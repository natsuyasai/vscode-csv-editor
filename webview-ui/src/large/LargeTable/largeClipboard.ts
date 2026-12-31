import type { LargeOp, LargeRange } from "@message/largeMessages";
import type { GridBounds } from "./cellNavigation";

/**
 * 大容量モードの表への貼り付けを、拡張機能へ送る編集操作にする。
 * - 選択が貼り付ける値の行数・列数の整数倍（値1つを含む）なら、選択の全体に繰り返す。そうでなければ左上から1回
 * - 末尾の行を超える分は行を追加する（insertRows）。大容量モードでは列を追加できないので、右端の列を超える分は切り詰める
 */

/** 貼り付ける範囲（行は表示順の位置、endRow は排他） */
export interface PastePlan {
  startRow: number;
  /** 置き換える既存の行の終わり */
  endRow: number;
  /** 末尾に追加する行数 */
  appendRows: number;
  startCol: number;
  /** 貼り付ける行数（置き換える行＋追加する行） */
  height: number;
  /** 切り詰めた後の最も長い行の列数 */
  width: number;
  /** 切り詰めた後のセル数（上限 MAX_RANGE_CELLS と比べる） */
  cellCount: number;
  /** 右端の列を超える分を切り詰めたか */
  truncatedColumns: boolean;
  /**
   * startRow から offset 行目の startCol 列から貼り付ける値（値の無い列は飛ばす）。
   * 上限を超える大きさもあるので、呼び出し側が上限を確かめた後に並べる
   */
  rowValues: (offset: number) => readonly string[];
}

/** 選択した範囲 selection に values を貼り付ける範囲。貼り付けるものが無ければ null */
export function planPaste(
  selection: LargeRange,
  values: readonly (readonly string[])[],
  { rowCount, colCount }: GridBounds
): PastePlan | null {
  const { startRow, startCol } = selection;
  if (startRow < 0 || startRow >= rowCount || startCol < 0 || startCol >= colCount) {
    return null;
  }
  // 数十万行でも引数の数の上限を超えないよう、展開（Math.max(...)）せずに数える
  let sourceWidth = 0;
  for (const row of values) {
    sourceWidth = Math.max(sourceWidth, row.length);
  }
  if (sourceWidth === 0) {
    return null;
  }
  const rows = selection.endRow - startRow;
  const cols = selection.endCol - startCol;
  if (rows % values.length === 0 && cols % sourceWidth === 0) {
    // 選択の全体に繰り返す（選択は表の中にあるので、切り詰めも追加も無い）
    return {
      startRow,
      endRow: selection.endRow,
      appendRows: 0,
      startCol,
      height: rows,
      width: cols,
      cellCount: rows * cols,
      truncatedColumns: false,
      rowValues: (offset) => {
        const source = values[offset % values.length];
        const row = new Array<string>(cols);
        for (let col = 0; col < cols; col++) {
          const value = source[col % sourceWidth];
          if (value !== undefined) {
            row[col] = value;
          }
        }
        return row;
      },
    };
  }

  const width = Math.min(sourceWidth, colCount - startCol);
  let cellCount = 0;
  for (const row of values) {
    cellCount += Math.min(row.length, width);
  }
  const endRow = Math.min(rowCount, startRow + values.length);
  return {
    startRow,
    endRow,
    appendRows: startRow + values.length - endRow,
    startCol,
    height: values.length,
    width,
    cellCount,
    truncatedColumns: sourceWidth > width,
    rowValues: (offset) => values[offset].slice(0, width),
  };
}

/** 末尾に行を追加し、startCol 列から values を置く insertRows（handles は values と同じ数の負のハンドル） */
export function buildAppendOp(
  values: readonly (readonly string[])[],
  startCol: number,
  handles: number[],
  colCount: number
): LargeOp {
  return {
    type: "insertRows",
    beforeHandle: null,
    handles,
    rows: values.map((row) =>
      Array.from({ length: colCount }, (_, col) => row[col - startCol] ?? "")
    ),
  };
}

/**
 * 取り寄せた対象の行（plan.startRow から順）に plan の値を貼り付けた setRow を作る。
 * 行全体と、そのうち貼り付ける列（cols）を送る。列が足りない行は空のセルで colCount 列まで埋める。
 * 内容が変わらない行の op は作らない
 */
export function buildPasteOps(
  target: { rows: readonly (readonly string[])[]; handles: readonly number[] },
  plan: { startCol: number; values: readonly (readonly string[])[] },
  colCount: number
): LargeOp[] {
  const ops: LargeOp[] = [];
  const count = Math.min(target.rows.length, target.handles.length, plan.values.length);
  for (let i = 0; i < count; i++) {
    const base = target.rows[i];
    const next = Array.from({ length: Math.max(colCount, base.length) }, (_, c) => base[c] ?? "");
    const cols: number[] = [];
    plan.values[i].forEach((value, j) => {
      next[plan.startCol + j] = value;
      cols.push(plan.startCol + j);
    });
    // 列が足りない行の、無いセルを空にするだけなら書き換えない
    if (next.some((value, c) => value !== (base[c] ?? ""))) {
      ops.push({ type: "setRow", handle: target.handles[i], row: next, cols });
    }
  }
  return ops;
}

/** 取り寄せた行を範囲の列で切る（列が足りない分は空のセル） */
export function sliceRangeRows(
  rows: readonly (readonly string[])[],
  { startCol, endCol }: Pick<LargeRange, "startCol" | "endCol">
): string[][] {
  return rows.map((row) =>
    Array.from({ length: endCol - startCol }, (_, i) => row[startCol + i] ?? "")
  );
}

/** 取り寄せた範囲の行（range.startRow から順）の、範囲の列のセルを空にする setRow を作る */
export function buildClearOps(
  target: { rows: readonly (readonly string[])[]; handles: readonly number[] },
  { startCol, endCol }: Pick<LargeRange, "startCol" | "endCol">,
  colCount: number
): LargeOp[] {
  const blank = Array.from({ length: endCol - startCol }, () => "");
  return buildPasteOps(target, { startCol, values: target.rows.map(() => blank) }, colCount);
}
