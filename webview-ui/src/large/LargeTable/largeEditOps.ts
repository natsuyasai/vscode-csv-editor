import type { LargeOp } from "@message/largeMessages";
import type { RowSource } from "../rowSource/RowSource";

/**
 * 表の操作から、拡張機能へ送る編集操作（LargeOp）を作る。
 * 行は表示位置ではなく、RowSource から引いたハンドルで指定する。
 */

/**
 * 行の1列だけを value に置き換える setRow。列が足りない行は空文字で colCount 列まで埋める。
 * row は古いことがあるので、書き換える列を cols に載せる（拡張機能は今の行のその列だけを置き換える）
 */
export function setCellOp(
  row: readonly string[],
  handle: number,
  col: number,
  value: string,
  colCount: number
): LargeOp {
  const next = Array.from({ length: Math.max(colCount, row.length, col + 1) }, (_, i) =>
    i === col ? value : (row[i] ?? "")
  );
  return { type: "setRow", handle, row: next, cols: [col] };
}

/** ヘッダーの1列だけを value に置き換えた setHeader */
export function setHeaderOp(header: readonly string[], col: number, value: string): LargeOp {
  return { type: "setHeader", header: header.map((name, i) => (i === col ? value : name)) };
}

type HandleLookup = Pick<RowSource, "getHandle">;

/**
 * viewIndex の行の上（above）または下（below）に空行を1行挿入する insertRows。
 * 下に挿入するときは、その行の直後（afterHandle）を指定する。ソート・フィルタ中は、表示の次の行が
 * ファイルの上でも次とは限らないため、次の行の直前にはしない。
 * 基準のハンドルが分からない（未取得の）ときは null
 */
export function insertRowOp(
  source: HandleLookup,
  viewIndex: number,
  where: "above" | "below",
  handle: number | readonly number[],
  colCount: number
): LargeOp | null {
  const handles = typeof handle === "number" ? [handle] : [...handle];
  const anchor = source.getHandle(viewIndex);
  if (anchor === undefined) {
    return null;
  }
  return {
    type: "insertRows",
    ...(where === "above" ? { beforeHandle: anchor } : { beforeHandle: null, afterHandle: anchor }),
    handles,
    rows: handles.map(() => Array.from({ length: colCount }, () => "")),
  };
}

/** viewIndex の行を削除する deleteRows。ハンドルが分からないときは null */
export function deleteRowOp(source: HandleLookup, viewIndex: number): LargeOp | null {
  const handle = source.getHandle(viewIndex);
  return handle === undefined ? null : { type: "deleteRows", handles: [handle] };
}
