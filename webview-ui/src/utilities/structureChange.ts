import { remapOnMove, shiftOnDelete, shiftOnInsert } from "./indexKeyRemap";

/**
 * 行・列の並びの変化（元に戻す・やり直しで、位置をキーにした設定を付け替えるために履歴に残す）。
 * 位置は、行ならヘッダー行を含むファイル上の行番号、列なら列番号。昇順に並べる
 */
export type StructureChange<Saved = unknown> =
  | {
      kind: "insert" | "delete";
      axis: "row" | "column";
      /** 挿入した行・列の挿入後の位置、または削除した行・列の削除前の位置 */
      indices: readonly number[];
      /** その行・列が表に無い間だけ覚えておく設定（削除したとき・挿入を元に戻したとき） */
      saved?: Saved;
    }
  | { kind: "move"; axis: "row" | "column"; from: number; to: number };

/** 付け替えの向き。undo は変化を取り消す、redo はもう一度行う */
export type StructureDirection = "undo" | "redo";

/** 変化をその向きに適用すると、対象の行・列が表に現れるなら true、消えるなら false（移動は undefined） */
export const isAppearing = (
  change: StructureChange,
  direction: StructureDirection
): boolean | undefined =>
  change.kind === "move" ? undefined : (change.kind === "insert") === (direction === "redo");

/** 位置をキーにした設定を、変化をその向きに適用した後の位置へ付け替える。消える行・列の設定は捨てる */
export const remapByStructure = <T>(
  source: Map<number, T>,
  change: StructureChange,
  direction: StructureDirection
): Map<number, T> => {
  if (change.kind === "move") {
    return direction === "redo"
      ? remapOnMove(source, change.from, change.to)
      : remapOnMove(source, change.to, change.from);
  }
  return isAppearing(change, direction)
    ? change.indices.reduce((keys, index) => shiftOnInsert(keys, index), source)
    : // 後ろから取り除く（前から取り除くと位置がずれる）
      change.indices.reduceRight((keys, index) => shiftOnDelete(keys, index), source);
};
