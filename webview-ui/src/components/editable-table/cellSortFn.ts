import { compareCellValues } from "@shared/sort/cellSort";
import type { SortFn } from "@tanstack/react-table";
import type { EditableTableFeatures } from "./tableFeatures";
import type { RowData } from "./types";

/**
 * 列定義の sortFn に指定するソート関数。比較の規則は大容量モードと共通（@shared/sort/cellSort）。
 *
 * TanStack Table は降順のとき戻り値の符号を反転する。空のセルは降順でも末尾にするため、
 * 降順では降順の比較結果を反転して返す。比較が同じ行は TanStack が元の順に並べる。
 */
export const cellSortFn: SortFn<EditableTableFeatures, RowData> = (rowA, rowB, columnId) => {
  const a = rowA.getValue<string>(columnId);
  const b = rowB.getValue<string>(columnId);
  const isDesc = rowA.table.atoms.sorting?.get().some((s) => s.id === columnId && s.desc);
  return isDesc ? -compareCellValues(a, b, "desc") : compareCellValues(a, b, "asc");
};
