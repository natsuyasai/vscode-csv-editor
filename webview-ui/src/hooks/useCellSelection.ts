import { useCallback, useEffect, useState } from "react";
import { identityRowIndexMapper } from "@/components/editable-table/rowIndexMapper";
import { escapeTsvCell, parseTsv } from "@/utilities/tsv";

/** 書き換えるセル。rowIdx はデータ位置 */
type CellUpdate = { rowIdx: number; colIdx: number; value: string };

/** セルの位置を並べた矩形範囲のキー */
const toRectKeys = (top: number, left: number, height: number, width: number) => {
  const keys = new Set<string>();
  for (let row = top; row < top + height; row++) {
    for (let col = left; col < left + width; col++) {
      keys.add(`${row}-${col}`);
    }
  }
  return keys;
};

/** 選択中のセルのキー("行-列")を位置にする */
const parseCellKey = (cellKey: string) => {
  const [row, col] = cellKey.split("-");
  return { row: parseInt(row), col: parseInt(col) };
};

/**
 * 選択中のセルを囲む矩形（表示位置）。
 * Math.min(...配列) の展開は大きな選択で引数の数の上限を超えるため、ループで求める
 */
const getSelectionBounds = (selectedCells: ReadonlySet<string>) => {
  const bounds = { minRow: Infinity, maxRow: -Infinity, minCol: Infinity, maxCol: -Infinity };
  selectedCells.forEach((cellKey) => {
    const { row, col } = parseCellKey(cellKey);
    bounds.minRow = Math.min(bounds.minRow, row);
    bounds.maxRow = Math.max(bounds.maxRow, row);
    bounds.minCol = Math.min(bounds.minCol, col);
    bounds.maxCol = Math.max(bounds.maxCol, col);
  });
  return bounds;
};

/**
 * セル選択機能のカスタムフック
 * 複数セルの選択、一括編集、コピー&ペースト機能を提供
 *
 * 選択状態(selectedCells のキー)の行は「表示位置」(ソート・フィルター後の並び)で保持する。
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
  const [selectedCells, setSelectedCells] = useState<Set<string>>(new Set());
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectionStart, setSelectionStart] = useState<{ row: number; col: number } | null>(null);

  // セルキーを生成するヘルパー関数
  const getCellKey = (row: number, col: number) => `${row}-${col}`;

  // マウスダウン時のハンドラー（選択開始）
  const handleCellMouseDown = useCallback((row: number, col: number) => {
    setIsSelecting(true);
    setSelectionStart({ row, col });
    setSelectedCells(new Set([getCellKey(row, col)]));
  }, []);

  // マウスエンター時のハンドラー（範囲選択）
  const handleCellMouseEnter = useCallback(
    (row: number, col: number) => {
      if (!isSelecting || !selectionStart) return;

      const minRow = Math.min(selectionStart.row, row);
      const maxRow = Math.max(selectionStart.row, row);
      const minCol = Math.min(selectionStart.col, col);
      const maxCol = Math.max(selectionStart.col, col);

      const newSelection = new Set<string>();
      for (let r = minRow; r <= maxRow; r++) {
        for (let c = minCol; c <= maxCol; c++) {
          newSelection.add(getCellKey(r, c));
        }
      }
      setSelectedCells(newSelection);
    },
    [isSelecting, selectionStart]
  );

  // マウスアップ時のハンドラー（選択終了）
  const handleCellMouseUp = useCallback(() => {
    setIsSelecting(false);
  }, []);

  // Shiftクリック時のハンドラー（範囲選択）
  const handleShiftClick = useCallback(
    (row: number, col: number) => {
      if (!selectionStart) {
        // 選択開始位置がない場合は通常のクリックと同じ
        setSelectionStart({ row, col });
        setSelectedCells(new Set([getCellKey(row, col)]));
        return;
      }

      // 選択開始位置から現在のセルまでの範囲を選択
      // 注: selectionStartは更新しない（範囲選択の基準点を保持）
      const minRow = Math.min(selectionStart.row, row);
      const maxRow = Math.max(selectionStart.row, row);
      const minCol = Math.min(selectionStart.col, col);
      const maxCol = Math.max(selectionStart.col, col);

      const newSelection = new Set<string>();
      for (let r = minRow; r <= maxRow; r++) {
        for (let c = minCol; c <= maxCol; c++) {
          newSelection.add(getCellKey(r, c));
        }
      }
      setSelectedCells(newSelection);
    },
    [selectionStart]
  );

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
    (value: string): CellUpdate[] =>
      Array.from(selectedCells).flatMap((cellKey) => {
        const { row, col } = parseCellKey(cellKey);
        const dataRow = viewToDataIndex(row);
        return dataRow === undefined ? [] : [{ rowIdx: dataRow, colIdx: col, value }];
      }),
    [selectedCells, viewToDataIndex]
  );

  // 選択中のセルに一括で値を設定
  const handleBulkEdit = useCallback(() => {
    if (selectedCells.size === 0) {
      return;
    }

    const value = window.prompt("選択したセルに設定する値を入力してください:");
    if (value === null) {
      return; // キャンセルされた
    }

    writeCells(toSelectionUpdates(value));

    // 選択をクリア
    setSelectedCells(new Set());
  }, [selectedCells, toSelectionUpdates, writeCells]);

  // 選択中のセルをクリップボードへ書き込む。書き込めた場合は true
  const copySelection = useCallback(async (): Promise<boolean> => {
    if (selectedCells.size === 0) {
      return false;
    }

    // TSV形式でデータを作成（Excelと互換性あり）
    const { minRow, maxRow, minCol, maxCol } = getSelectionBounds(selectedCells);

    const rows: string[] = [];
    for (let row = minRow; row <= maxRow; row++) {
      const cols: string[] = [];
      for (let col = minCol; col <= maxCol; col++) {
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
  }, [selectedCells, data, viewToDataIndex]);

  // 選択中のセルをコピー
  const handleCopy = useCallback(async () => {
    await copySelection();
  }, [copySelection]);

  // 選択中の全セルを1回の書き込みで空にする（選択は残す）
  const clearSelectedValues = useCallback(() => {
    if (selectedCells.size === 0) {
      return;
    }
    writeCells(toSelectionUpdates(""));
  }, [selectedCells, toSelectionUpdates, writeCells]);

  // 切り取り。コピーできた場合だけ空にする
  const handleCut = useCallback(async () => {
    if (await copySelection()) {
      clearSelectedValues();
    }
  }, [copySelection, clearSelectedValues]);

  // クリップボードからペースト
  const handlePaste = useCallback(async () => {
    if (selectedCells.size === 0) {
      return;
    }

    try {
      const rows = parseTsv(await navigator.clipboard.readText());
      if (rows.length === 0) {
        return;
      }

      const { minRow, maxRow, minCol, maxCol } = getSelectionBounds(selectedCells);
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
      setSelectionStart({ row: minRow, col: minCol });
      setSelectedCells(toRectKeys(minRow, minCol, height, width));
    } catch (err) {
      console.error("クリップボードからの読み取りに失敗しました:", err);
    }
  }, [selectedCells, data, writeCells, viewToDataIndex]);

  // 表の行数・列数が減って範囲外になったセルを、選択から外す
  const pruneSelection = useCallback((rowCount: number, columnCount: number) => {
    setSelectedCells((old) => {
      const kept = Array.from(old).filter((cellKey) => {
        const { row, col } = parseCellKey(cellKey);
        return row < rowCount && col < columnCount;
      });
      return kept.length === old.size ? old : new Set(kept);
    });
  }, []);

  // 選択をクリア
  const clearSelection = useCallback(() => {
    setSelectedCells(new Set());
  }, []);

  return {
    selectedCells,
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
    pruneSelection,
  };
};
