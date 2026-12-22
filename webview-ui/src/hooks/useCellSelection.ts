import { useCallback, useEffect, useMemo, useState } from "react";
import { identityRowIndexMapper } from "@/components/editable-table/rowIndexMapper";
import { isInRange, type CellRange } from "@/utilities/cellRange";
import { clampRange, rangeArea, rangeBetween, type CellPosition } from "@/utilities/gridSelection";
import { escapeTsvCell, parseTsv } from "@/utilities/tsv";

/** 書き換えるセル。rowIdx はデータ位置 */
type CellUpdate = { rowIdx: number; colIdx: number; value: string };

/** 選択範囲の始点と終点。始点を固定して終点を動かすことで広げる */
type Selection = { anchor: CellPosition; focus: CellPosition };

/**
 * セル選択機能のカスタムフック
 * 矩形の範囲選択、一括編集、コピー&ペースト機能を提供
 *
 * 選択範囲の行は「表示位置」(ソート・フィルター後の並び)で保持する。
 * `data` や `updateCellsCallback` が扱う行は「データ位置」なので、
 * `viewToDataIndex` で表示位置からデータ位置へ変換して読み書きする。
 *
 * @param data - 元データ（データ位置で参照）
 * @param setData - 履歴管理なしのフォールバック用
 * @param updateCellsCallback - セル更新コールバック（rowIdx はデータ位置）。
 *   `expand` を指定した場合は、表の範囲外のセルに合わせて行・列を足す
 * @param viewToDataIndex - 表示位置からデータ位置への変換（省略時は一致）
 */
export const useCellSelection = <TData extends Record<string, unknown>>(
  data: TData[],
  setData: React.Dispatch<React.SetStateAction<TData[]>>,
  updateCellsCallback?: (cells: CellUpdate[], options?: { expand?: boolean }) => void,
  viewToDataIndex: (viewIndex: number) => number | undefined = identityRowIndexMapper.toDataIndex
) => {
  const [selection, setSelection] = useState<Selection | null>(null);
  const [isSelecting, setIsSelecting] = useState(false);

  const selectionRange = useMemo(
    () => (selection === null ? null : rangeBetween(selection.anchor, selection.focus)),
    [selection]
  );
  const selectedCount = selectionRange === null ? 0 : rangeArea(selectionRange);
  const isCellSelected = useCallback(
    (row: number, col: number) => selectionRange !== null && isInRange(selectionRange, row, col),
    [selectionRange]
  );

  // 矩形を選択する（始点は左上）
  const selectRange = useCallback((range: CellRange) => {
    setSelection({
      anchor: { row: range.startRow, col: range.startCol },
      focus: { row: range.endRow, col: range.endCol },
    });
  }, []);

  // マウスダウン時のハンドラー（選択開始）
  const handleCellMouseDown = useCallback((row: number, col: number) => {
    setIsSelecting(true);
    setSelection({ anchor: { row, col }, focus: { row, col } });
  }, []);

  // マウスエンター時のハンドラー（範囲選択）
  const handleCellMouseEnter = useCallback(
    (row: number, col: number) => {
      if (!isSelecting) return;
      setSelection((old) => old && { anchor: old.anchor, focus: { row, col } });
    },
    [isSelecting]
  );

  // マウスアップ時のハンドラー（選択終了）
  const handleCellMouseUp = useCallback(() => {
    setIsSelecting(false);
  }, []);

  // Shiftクリック時のハンドラー（始点を保ったまま範囲を広げる。選択が無ければ1セル）
  const handleShiftClick = useCallback((row: number, col: number) => {
    setSelection((old) => ({ anchor: old?.anchor ?? { row, col }, focus: { row, col } }));
  }, []);

  // ドキュメント全体でのマウスアップイベントを監視
  useEffect(() => {
    const handleDocumentMouseUp = () => {
      setIsSelecting(false);
    };
    document.addEventListener("mouseup", handleDocumentMouseUp);
    return () => {
      document.removeEventListener("mouseup", handleDocumentMouseUp);
    };
  }, []);

  // セルへの書き込み。コールバック(履歴管理あり)が無ければ setData を直接使う
  const writeCells = useCallback(
    (cells: CellUpdate[], options: { expand: boolean } = { expand: false }) => {
      if (updateCellsCallback) {
        updateCellsCallback(cells, options);
        return;
      }
      setData((old) => {
        const newData = [...old];
        cells.forEach(({ rowIdx, colIdx, value }) => {
          if (newData[rowIdx]) {
            newData[rowIdx] = { ...newData[rowIdx], [`col${colIdx}`]: value };
          }
        });
        return newData;
      });
    },
    [setData, updateCellsCallback]
  );

  // 選択中の全セルを同じ値にする書き込み内容
  const toSelectionUpdates = useCallback(
    (value: string): CellUpdate[] => {
      const updates: CellUpdate[] = [];
      if (selectionRange === null) return updates;
      for (let row = selectionRange.startRow; row <= selectionRange.endRow; row++) {
        const dataRow = viewToDataIndex(row);
        if (dataRow === undefined) continue;
        for (let col = selectionRange.startCol; col <= selectionRange.endCol; col++) {
          updates.push({ rowIdx: dataRow, colIdx: col, value });
        }
      }
      return updates;
    },
    [selectionRange, viewToDataIndex]
  );

  // 選択中のセルに一括で値を設定し、選択を解除する
  const handleBulkEdit = useCallback(
    (value: string) => {
      if (selectionRange === null) {
        return;
      }
      writeCells(toSelectionUpdates(value));
      setSelection(null);
    },
    [selectionRange, toSelectionUpdates, writeCells]
  );

  // 選択中のセルをクリップボードへ書き込む。書き込めた場合は true
  const copySelection = useCallback(async (): Promise<boolean> => {
    if (selectionRange === null) {
      return false;
    }

    // TSV形式でデータを作成（Excelと互換性あり）
    const { startRow, endRow, startCol, endCol } = selectionRange;

    const rows: string[] = [];
    for (let row = startRow; row <= endRow; row++) {
      const cols: string[] = [];
      for (let col = startCol; col <= endCol; col++) {
        const columnId = `col${col}`;
        const dataRow = viewToDataIndex(row);
        const value = (dataRow === undefined ? "" : (data[dataRow]?.[columnId] as string)) ?? "";
        cols.push(escapeTsvCell(value));
      }
      rows.push(cols.join("\t"));
    }

    // 最後の行が空のセル1つだけだと、貼り付けの解析で行が落ちるため改行を足す
    const text = rows.join("\n") + (rows[rows.length - 1] === "" ? "\n" : "");

    // クリップボードにコピー
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      console.error("クリップボードへのコピーに失敗しました:", err);
      return false;
    }
  }, [selectionRange, data, viewToDataIndex]);

  // 選択中のセルをコピー
  const handleCopy = useCallback(async () => {
    await copySelection();
  }, [copySelection]);

  // 選択中の全セルを1回の書き込みで空にする（選択は残す）
  const clearSelectedValues = useCallback(() => {
    if (selectionRange === null) {
      return;
    }
    writeCells(toSelectionUpdates(""));
  }, [selectionRange, toSelectionUpdates, writeCells]);

  // 切り取り。コピーできた場合だけ空にする
  const handleCut = useCallback(async () => {
    if (await copySelection()) {
      clearSelectedValues();
    }
  }, [copySelection, clearSelectedValues]);

  // クリップボードからペースト
  const handlePaste = useCallback(async () => {
    if (selectionRange === null) {
      return;
    }

    try {
      const rows = parseTsv(await navigator.clipboard.readText());
      if (rows.length === 0) {
        return;
      }

      const { startRow: minRow, endRow: maxRow, startCol: minCol, endCol: maxCol } = selectionRange;
      const clipHeight = rows.length;
      const clipWidth = rows.reduce((max, row) => Math.max(max, row.length), 0);
      const selectionHeight = maxRow - minRow + 1;
      const selectionWidth = maxCol - minCol + 1;
      // 選択範囲がコピー元の行数・列数の整数倍なら繰り返して埋め、そうでなければ左上から貼り付ける
      const isTiling = selectionHeight % clipHeight === 0 && selectionWidth % clipWidth === 0;
      const height = isTiling ? selectionHeight : clipHeight;
      const width = isTiling ? selectionWidth : clipWidth;

      const cellUpdates: CellUpdate[] = [];
      let appendedRowCount = 0;
      for (let rowOffset = 0; rowOffset < height; rowOffset++) {
        // 貼り付け位置は表示位置で計算し、書き込みはデータ位置へ変換する。
        // 表示の下端を超える行は、データの末尾に足す
        let dataRow = viewToDataIndex(minRow + rowOffset);
        if (dataRow === undefined || dataRow >= data.length) {
          dataRow = data.length + appendedRowCount;
          appendedRowCount++;
        }
        for (let colOffset = 0; colOffset < width; colOffset++) {
          const value = rows[rowOffset % clipHeight][colOffset % clipWidth];
          if (value !== undefined) {
            cellUpdates.push({ rowIdx: dataRow, colIdx: minCol + colOffset, value });
          }
        }
      }
      writeCells(cellUpdates, { expand: true });

      // 貼り付けた範囲を選択する
      selectRange({
        startRow: minRow,
        endRow: minRow + height - 1,
        startCol: minCol,
        endCol: minCol + width - 1,
      });
    } catch (err) {
      console.error("クリップボードからの読み取りに失敗しました:", err);
    }
  }, [selectionRange, data, writeCells, viewToDataIndex, selectRange]);

  // 表の行数・列数が減ったら、範囲外になった部分を選択から外す
  const clampSelection = useCallback((rowCount: number, columnCount: number) => {
    setSelection((old) => {
      if (old === null) return old;
      const current = rangeBetween(old.anchor, old.focus);
      if (current.endRow < rowCount && current.endCol < columnCount) return old;
      const range = clampRange(current, rowCount, columnCount);
      return (
        range && {
          anchor: { row: range.startRow, col: range.startCol },
          focus: { row: range.endRow, col: range.endCol },
        }
      );
    });
  }, []);

  // 選択をクリア
  const clearSelection = useCallback(() => {
    setSelection(null);
  }, []);

  return {
    selectionRange,
    selectedCount,
    isCellSelected,
    selectRange,
    handleCellMouseDown,
    handleCellMouseEnter,
    handleCellMouseUp,
    handleShiftClick,
    handleBulkEdit,
    handleCopy,
    handleCut,
    clearSelectedValues,
    handlePaste,
    clearSelection,
    clampSelection,
  };
};
