import type { ColumnFiltersState, SortingState } from "@tanstack/react-table";
import type { CellAlignment } from "@/types";
import { remapColumnIds } from "@/utilities/columnIdRemap";
import {
  isAppearing,
  remapByStructure,
  type StructureChange,
  type StructureDirection,
} from "@/utilities/structureChange";

/** 表に無い間だけ覚えておく、行・列の設定（位置をキーにする） */
export interface SavedSettings {
  heights?: Map<number, number>;
  widths?: Map<number, number>;
  alignments?: Map<number, CellAlignment>;
  filters?: ColumnFiltersState;
  /** ソートの条件と、複数列ソートの中での順番。rest は残ったソートの条件の数 */
  sorting?: { items: { order: number; item: SortingState[number] }[]; rest: number };
}

type MapUpdater<T> = (update: (prev: Map<number, T>) => Map<number, T>) => void;

interface UseStructureSettingsOptions {
  /** ファイル上の行番号からデータ行の位置を引く差（ヘッダー行があれば 1） */
  headerOffset: number;
  rowHeights: Map<number, number>;
  updateRowHeights: MapUpdater<number>;
  columnWidths: Map<number, number>;
  updateColumnWidths: MapUpdater<number>;
  columnAlignments: Record<number, CellAlignment>;
  updateColumnAlignments: MapUpdater<CellAlignment>;
  sorting: SortingState;
  setSorting: (update: (prev: SortingState) => SortingState) => void;
  columnFilters: ColumnFiltersState;
  setColumnFilters: (update: (prev: ColumnFiltersState) => ColumnFiltersState) => void;
}

const pick = <T>(source: Map<number, T>, keys: readonly number[]): Map<number, T> =>
  new Map(keys.flatMap((key) => (source.has(key) ? [[key, source.get(key) as T] as const] : [])));

/**
 * 元に戻す・やり直しで行・列の並びが変わるときに、位置をキーにした設定（行の高さ・列幅・文字寄せ・
 * ソート・フィルター）を、同じ行・列に付いたままにする。
 * 削除を元に戻すと、削除したときの設定も戻す（モデル: formal/quint/columnHistory.qnt）
 */
export const useStructureSettings = (options: UseStructureSettingsOptions) => {
  const {
    headerOffset,
    rowHeights,
    updateRowHeights,
    columnWidths,
    updateColumnWidths,
    columnAlignments,
    updateColumnAlignments,
    sorting,
    setSorting,
    columnFilters,
    setColumnFilters,
  } = options;

  /** 表から消える行・列の設定を取り出す（消す前に呼ぶ） */
  const saveSettings = (axis: "row" | "column", indices: readonly number[]): SavedSettings => {
    if (axis === "row") {
      const dataRows = indices.map((index) => index - headerOffset);
      return {
        heights: new Map(
          [...pick(rowHeights, dataRows)].map(([row, height]) => [row + headerOffset, height])
        ),
      };
    }
    const ids = new Set(indices.map((index) => `col${index}`));
    const items = sorting.flatMap((item, order) => (ids.has(item.id) ? [{ order, item }] : []));
    return {
      widths: pick(columnWidths, indices),
      alignments: pick(
        new Map(Object.entries(columnAlignments).map(([key, value]) => [Number(key), value])),
        indices
      ),
      filters: columnFilters.filter((filter) => ids.has(filter.id)),
      sorting: { items, rest: sorting.length - items.length },
    };
  };

  /** 変化を元に戻す・やり直すときに設定を付け替え、履歴の反対側に残す変化を返す */
  const restoreSettings = (
    change: StructureChange<SavedSettings>,
    direction: StructureDirection
  ): StructureChange<SavedSettings> => {
    const saved =
      change.kind !== "move" && isAppearing(change, direction) ? (change.saved ?? {}) : {};
    const remap = <T>(prev: Map<number, T>, kept?: Map<number, T>): Map<number, T> =>
      new Map([...remapByStructure(prev, change, direction), ...(kept ?? [])]);

    const { axis } = change;
    let next: StructureChange<SavedSettings> = change;
    if (change.kind !== "move") {
      const { kind, indices } = change;
      next = isAppearing(change, direction)
        ? { kind, axis, indices }
        : { kind, axis, indices, saved: saveSettings(axis, indices) };
    }

    if (axis === "row") {
      // 行の高さはデータ行の位置で持つので、ファイル上の行番号に直してから付け替える
      updateRowHeights((prev) => {
        const byFileRow = new Map([...prev].map(([row, height]) => [row + headerOffset, height]));
        return new Map(
          [...remap(byFileRow, saved.heights)].map(([row, height]) => [row - headerOffset, height])
        );
      });
      return next;
    }
    const remapKeys = (keys: Map<number, true>) => remapByStructure(keys, change, direction);
    updateColumnWidths((prev) => remap(prev, saved.widths));
    updateColumnAlignments((prev) => remap(prev, saved.alignments));
    setColumnFilters((prev) => {
      const kept = saved.filters ?? [];
      const remapped = remapColumnIds(prev, remapKeys) as ColumnFiltersState;
      return kept.length === 0 ? remapped : [...remapped, ...kept];
    });
    setSorting((prev) => {
      const remapped = remapColumnIds(prev, remapKeys) as SortingState;
      // その間に別の列でソートし直していたら、消えていた列のソートは戻さない
      if (
        !saved.sorting ||
        saved.sorting.items.length === 0 ||
        prev.length !== saved.sorting.rest
      ) {
        return remapped;
      }
      const restored = [...remapped];
      for (const { order, item } of saved.sorting.items) {
        restored.splice(order, 0, item);
      }
      return restored;
    });
    return next;
  };

  return { saveSettings, restoreSettings };
};
