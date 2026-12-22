import type { LargeOp, LargeRange } from "@message/largeMessages";
import type { CellPosition, GridBounds } from "./cellNavigation";

/**
 * 大容量モードの表への貼り付けを、拡張機能へ送る編集操作（行ごとの setRow）にする。
 * 通常モードと同じく選択の左上を起点にし、末尾の行を超える分は切り詰める（行は追加しない）。
 * 大容量モードでは列を追加できないので、右端の列を超える分も切り詰める
 */

/** 貼り付ける範囲（行は表示順の位置、endRow は排他） */
export interface PastePlan {
  startRow: number;
  endRow: number;
  startCol: number;
  /** 切り詰めた後の貼り付ける値（行ごとに長さが違ってよい） */
  values: string[][];
  /** 切り詰めた後のセル数（上限 MAX_RANGE_CELLS と比べる） */
  cellCount: number;
  /** 切り詰めた後の最も長い行の列数 */
  width: number;
}

/** 起点 origin から values を貼り付ける範囲。貼り付けるものが無ければ null */
export function planPaste(
  origin: CellPosition,
  values: readonly (readonly string[])[],
  { rowCount, colCount }: GridBounds
): PastePlan | null {
  if (origin.row < 0 || origin.row >= rowCount || origin.col < 0 || origin.col >= colCount) {
    return null;
  }
  const maxCols = colCount - origin.col;
  const kept = values.slice(0, rowCount - origin.row).map((row) => row.slice(0, maxCols));
  if (kept.length === 0) {
    return null;
  }
  // 数十万行でも引数の数の上限を超えないよう、展開（Math.max(...)）せずに数える
  let cellCount = 0;
  let width = 0;
  for (const row of kept) {
    cellCount += row.length;
    width = Math.max(width, row.length);
  }
  return {
    startRow: origin.row,
    endRow: origin.row + kept.length,
    startCol: origin.col,
    values: kept,
    cellCount,
    width,
  };
}

/**
 * 取り寄せた対象の行（plan.startRow から順）に plan の値を貼り付けた setRow を作る。
 * 行全体を送るので、列が足りない行は空のセルで colCount 列まで埋める。内容が変わらない行の op は作らない
 */
export function buildPasteOps(
  target: { rows: readonly (readonly string[])[]; handles: readonly number[] },
  plan: Pick<PastePlan, "startCol" | "values">,
  colCount: number
): LargeOp[] {
  const ops: LargeOp[] = [];
  const count = Math.min(target.rows.length, target.handles.length, plan.values.length);
  for (let i = 0; i < count; i++) {
    const base = target.rows[i];
    const next = Array.from({ length: Math.max(colCount, base.length) }, (_, c) => base[c] ?? "");
    plan.values[i].forEach((value, j) => {
      next[plan.startCol + j] = value;
    });
    // 列が足りない行の、無いセルを空にするだけなら書き換えない
    if (next.some((value, c) => value !== (base[c] ?? ""))) {
      ops.push({ type: "setRow", handle: target.handles[i], row: next });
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
