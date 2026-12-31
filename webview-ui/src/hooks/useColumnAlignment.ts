import { useCallback, useState } from "react";
import { CellAlignment } from "@/types";
import { remapOnMove, shiftOnDelete, shiftOnInsert } from "@/utilities/indexKeyRemap";

/**
 * 列の配置調整機能のカスタムフック
 * 各列の水平・垂直配置を管理する
 *
 * @param selectedColumnIndex - 現在選択されている列のインデックス
 * @param lastSelectedColumnIndex - 複数列を選択している場合の末尾の列
 * @returns 配置管理の状態とハンドラー
 */
export const useColumnAlignment = (
  selectedColumnIndex: number | null,
  lastSelectedColumnIndex: number | null = selectedColumnIndex
) => {
  const [columnAlignments, setColumnAlignments] = useState<Record<number, CellAlignment>>({});

  /**
   * 選択された列の配置を変更する
   */
  const handleAlignmentChange = useCallback(
    (alignment: CellAlignment) => {
      if (selectedColumnIndex === null) return;

      setColumnAlignments((prev) => {
        const next = { ...prev };
        for (let c = selectedColumnIndex; c <= (lastSelectedColumnIndex ?? c); c++) {
          next[c] = alignment;
        }
        return next;
      });
    },
    [selectedColumnIndex, lastSelectedColumnIndex]
  );

  /**
   * 選択された列の現在の配置を取得する
   */
  const getCurrentAlignment = useCallback((): CellAlignment => {
    if (selectedColumnIndex === null) {
      return { vertical: "center", horizontal: "left" };
    }
    return columnAlignments[selectedColumnIndex] || { vertical: "center", horizontal: "left" };
  }, [selectedColumnIndex, columnAlignments]);

  /**
   * 指定された列の配置を取得する
   */
  const getColumnAlignment = useCallback(
    (columnIndex: number): CellAlignment | undefined => {
      return columnAlignments[columnIndex];
    },
    [columnAlignments]
  );

  /**
   * 列が挿入されたとき、設定が同じ列に付いたままになるようキーを付け替える
   */
  const onColumnInserted = useCallback((index: number) => {
    setColumnAlignments((prev) => shiftOnInsert(prev, index));
  }, []);

  /**
   * 列が削除されたとき、削除された列の設定を破棄し、後続のキーを付け替える
   */
  const onColumnDeleted = useCallback((index: number) => {
    setColumnAlignments((prev) => shiftOnDelete(prev, index));
  }, []);

  /**
   * 列が移動されたとき、設定が移動した列に付いていくようキーを付け替える
   */
  const onColumnMoved = useCallback((from: number, to: number) => {
    setColumnAlignments((prev) => remapOnMove(prev, from, to));
  }, []);

  /** 列番号をキーにした Map として配置をまとめて書き換える（元に戻す・やり直しでの付け替え） */
  const updateColumnAlignments = useCallback(
    (update: (prev: Map<number, CellAlignment>) => Map<number, CellAlignment>) => {
      setColumnAlignments((prev) =>
        Object.fromEntries(
          update(new Map(Object.entries(prev).map(([key, value]) => [Number(key), value])))
        )
      );
    },
    []
  );

  return {
    columnAlignments,
    updateColumnAlignments,
    handleAlignmentChange,
    getCurrentAlignment,
    getColumnAlignment,
    onColumnInserted,
    onColumnDeleted,
    onColumnMoved,
  };
};
