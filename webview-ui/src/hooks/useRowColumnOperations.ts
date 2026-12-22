import { useCallback } from "react";
import type { RowIndexMapper } from "@/components/editable-table/rowIndexMapper";
import type { CellRange } from "@/utilities/cellRange";
import type { CellPosition } from "@/utilities/gridSelection";
import type { NextViewSelection } from "./useCellSelection";

interface UseRowColumnOperationsOptions {
  selectionRange: CellRange | null;
  activeCell: CellPosition | null;
  isRowSelection: boolean;
  isColumnSelection: boolean;
  mapperRef: React.RefObject<RowIndexMapper>;
  dataRowCount: number;
  columnCount: number;
  insertRows: (index: number, count: number) => string[];
  deleteRows: (indices: number[]) => void;
  insertCols: (index: number, count: number) => void;
  deleteCols: (index: number, count: number) => void;
  /** 行・列の位置に紐づく設定(高さ・幅・文字寄せ)の付け替え */
  onRowInserted: (index: number) => void;
  onRowDeleted: (index: number) => void;
  onColumnInserted: (index: number) => void;
  onColumnDeleted: (index: number) => void;
  selectInNextView: (selection: NextViewSelection) => void;
  keepRows: (rowIds: readonly string[]) => void;
}

/**
 * 選択範囲に対する行・列の挿入と削除。どれも1回の元に戻すで取り消せる。
 * 挿入の後は追加した行・列を、削除の後は次の行・列を選択する
 */
export const useRowColumnOperations = ({
  selectionRange,
  activeCell,
  isRowSelection,
  isColumnSelection,
  mapperRef,
  dataRowCount,
  columnCount,
  insertRows,
  deleteRows,
  insertCols,
  deleteCols,
  onRowInserted,
  onRowDeleted,
  onColumnInserted,
  onColumnDeleted,
  selectInNextView,
  keepRows,
}: UseRowColumnOperationsOptions) => {
  // 列全体の選択は全行を含むが、行の操作ではアクティブセルの行だけを対象にする（列の操作も同様）
  const isColumnsOnly = isColumnSelection && !isRowSelection;
  const isRowsOnly = isRowSelection && !isColumnSelection;
  const rowSpan = useCallback((): { startRow: number; endRow: number } | null => {
    if (selectionRange === null) return null;
    if (isColumnsOnly && activeCell !== null) {
      return { startRow: activeCell.row, endRow: activeCell.row };
    }
    return selectionRange;
  }, [selectionRange, isColumnsOnly, activeCell]);
  const columnSpan = useCallback((): { startCol: number; endCol: number } | null => {
    if (selectionRange === null) return null;
    if (isRowsOnly && activeCell !== null) {
      return { startCol: activeCell.col, endCol: activeCell.col };
    }
    return selectionRange;
  }, [selectionRange, isRowsOnly, activeCell]);

  /** 追加する行を position(データ位置)に入れ、viewRow(表示位置)から選択する */
  const insertRowsAt = useCallback(
    (position: number, count: number, viewRow: number, columns: [number, number]) => {
      const rowIds = insertRows(position, count);
      for (let i = 0; i < count; i++) {
        onRowInserted(position);
      }
      keepRows(rowIds);
      selectInNextView({
        range: {
          startRow: viewRow,
          endRow: viewRow + count - 1,
          startCol: columns[0],
          endCol: columns[1],
        },
        activeCol: Math.min(Math.max(activeCell?.col ?? columns[0], columns[0]), columns[1]),
        coversAllColumns: isRowSelection,
        rowIds,
      });
    },
    [insertRows, onRowInserted, keepRows, selectInNextView, activeCell, isRowSelection]
  );

  const insertRowsBySelection = useCallback(
    (placement: "above" | "below") => {
      const rows = rowSpan();
      if (rows === null || selectionRange === null) return;
      const { startRow, endRow } = rows;
      const { startCol, endCol } = selectionRange;
      const target = placement === "above" ? startRow : endRow;
      const dataRow = mapperRef.current.toDataIndex(target);
      if (dataRow === undefined) return;
      const offset = placement === "above" ? 0 : 1;
      insertRowsAt(dataRow + offset, endRow - startRow + 1, target + offset, [startCol, endCol]);
    },
    [rowSpan, selectionRange, mapperRef, insertRowsAt]
  );

  /** ツールバーの行の追加。選択している行があればその下に、無ければ末尾に1行足す */
  const addRows = useCallback(() => {
    if (selectionRange === null || isColumnsOnly) {
      const viewRowCount = mapperRef.current.viewRowCount;
      insertRowsAt(
        dataRowCount,
        1,
        Number.isFinite(viewRowCount) ? viewRowCount : dataRowCount,
        [0, 0]
      );
    } else {
      insertRowsBySelection("below");
    }
  }, [selectionRange, isColumnsOnly, mapperRef, dataRowCount, insertRowsAt, insertRowsBySelection]);

  const deleteSelectedRows = useCallback(() => {
    const rows = rowSpan();
    if (rows === null || selectionRange === null) return;
    const { startRow, endRow } = rows;
    const { startCol, endCol } = selectionRange;
    const indices: number[] = [];
    for (let row = startRow; row <= endRow; row++) {
      const dataRow = mapperRef.current.toDataIndex(row);
      if (dataRow !== undefined) indices.push(dataRow);
    }
    if (indices.length === 0) return;
    deleteRows(indices);
    // 後ろの行から付け替える（前から付け替えると位置がずれる）
    [...indices].sort((a, b) => b - a).forEach(onRowDeleted);
    selectInNextView({
      range: { startRow, endRow: startRow, startCol, endCol },
      activeCol: activeCell?.col ?? startCol,
      coversAllColumns: isRowSelection,
    });
  }, [
    rowSpan,
    selectionRange,
    mapperRef,
    deleteRows,
    onRowDeleted,
    selectInNextView,
    activeCell,
    isRowSelection,
  ]);

  /** position に列を入れて、追加した列を選択する */
  const insertColumnsAt = useCallback(
    (position: number, count: number) => {
      insertCols(position, count);
      for (let i = 0; i < count; i++) {
        onColumnInserted(position);
      }
      selectInNextView({
        range: {
          startRow: selectionRange?.startRow ?? 0,
          endRow: selectionRange?.endRow ?? 0,
          startCol: position,
          endCol: position + count - 1,
        },
        activeCol: position,
        coversAllRows: isColumnSelection,
      });
    },
    [insertCols, onColumnInserted, selectInNextView, selectionRange, isColumnSelection]
  );

  const insertColumnsBySelection = useCallback(
    (placement: "left" | "right") => {
      const columns = columnSpan();
      if (columns === null) return;
      const { startCol, endCol } = columns;
      insertColumnsAt(placement === "left" ? startCol : endCol + 1, endCol - startCol + 1);
    },
    [columnSpan, insertColumnsAt]
  );

  /** ツールバーの列の追加。列を選択していればその左に、そうでなければ末尾に足す */
  const addColumns = useCallback(() => {
    if (isColumnSelection) {
      insertColumnsBySelection("left");
    } else {
      insertColumnsAt(columnCount, 1);
    }
  }, [isColumnSelection, insertColumnsBySelection, insertColumnsAt, columnCount]);

  const deleteSelectedColumns = useCallback(() => {
    const columns = columnSpan();
    if (columns === null || selectionRange === null) return;
    const { startCol, endCol } = columns;
    const { startRow, endRow } = selectionRange;
    const count = endCol - startCol + 1;
    deleteCols(startCol, count);
    for (let i = 0; i < count; i++) {
      onColumnDeleted(startCol);
    }
    selectInNextView({
      range: { startRow, endRow, startCol, endCol: startCol },
      activeCol: startCol,
      coversAllRows: isColumnSelection,
    });
  }, [
    columnSpan,
    selectionRange,
    deleteCols,
    onColumnDeleted,
    selectInNextView,
    isColumnSelection,
  ]);

  return {
    addRows,
    insertRowsBySelection,
    deleteSelectedRows,
    addColumns,
    insertColumnsBySelection,
    deleteSelectedColumns,
  };
};
