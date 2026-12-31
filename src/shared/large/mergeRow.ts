import type { LargeOp } from "../../message/largeMessages";

export type SetRowOp = Extract<LargeOp, { type: "setRow" }>;

/**
 * setRow を行 base に当てた後の行。cols があれば、その列だけを op の値にし、残りは base のままにする
 * （足りない列は空のセルで埋める）。cols が無ければ op の行全体に置き換える
 */
export function mergeRow(base: readonly string[], { row, cols }: SetRowOp): string[] {
  if (!cols) {
    return row;
  }
  const targets = new Set(cols);
  return Array.from({ length: Math.max(base.length, row.length) }, (_, col) =>
    targets.has(col) ? (row[col] ?? "") : (base[col] ?? "")
  );
}
