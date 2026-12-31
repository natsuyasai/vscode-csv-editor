import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { identityRowIndexMapper } from "@/components/editable-table/rowIndexMapper";
import { isInRange, type CellRange } from "@/utilities/cellRange";
import {
  followSelection,
  type GridSelection,
  type SelectionCorner,
} from "@/utilities/followSelection";
import { rangeArea, rangeBetween, type CellPosition } from "@/utilities/gridSelection";
import { escapeTsvCell, parseTsv } from "@/utilities/tsv";

/** 書き換えるセル。rowIdx はデータ位置 */
type CellUpdate = { rowIdx: number; colIdx: number; value: string };

/** 改行の違いを除いて同じ内容か（Windows のクリップボードは LF を CRLF に変える） */
const isSameClipboardText = (written: string | undefined, read: string): boolean =>
  written?.replace(/\r\n/g, "\n") === read.replace(/\r\n/g, "\n");

type NewSelection = GridSelection["request"];

/** 行・列の挿入/削除の後の表で選択する範囲 */
export interface NextViewSelection {
  range: CellRange;
  activeCol: number;
  coversAllRows?: boolean;
  coversAllColumns?: boolean;
  /** 範囲の行がどれか分かる場合の行ID（並び替えで離れた位置に移っても追える） */
  rowIds?: readonly string[];
}

/** コピー・切り取りをした範囲の目印（行は表示位置） */
export interface ClipMark {
  kind: "copy" | "cut";
  range: CellRange;
}

const singleSelection = (cell: CellPosition, request: NewSelection): GridSelection => ({
  anchor: cell,
  focus: cell,
  active: cell,
  request,
});

const rangeSelection = (range: CellRange, request: NewSelection): GridSelection => {
  const anchor = { row: range.startRow, col: range.startCol };
  return { anchor, focus: { row: range.endRow, col: range.endCol }, active: anchor, request };
};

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
  viewToDataIndex: (viewIndex: number) => number | undefined = identityRowIndexMapper.toDataIndex,
  /** コピー・貼り付けの結果を知らせる（表の下に表示する） */
  onNotice?: (message: string) => void
) => {
  const [selection, setSelection] = useState<GridSelection | null>(null);
  const [isSelecting, setIsSelecting] = useState(false);
  // 表示中の行ID（並びの変化を検出して選択を追従させる）
  const [view, setView] = useState<{ rowIds: readonly string[]; columnCount: number }>({
    rowIds: [],
    columnCount: 0,
  });
  const viewRowIdsRef = useRef<readonly string[]>([]);
  // コピー・切り取りをした範囲。データか行の並びが変わったら無効にする（Excel と同じ）
  const [clipSource, setClipSource] = useState<
    (ClipMark & { text: string; data: TData[]; rowIds: readonly string[] }) | null
  >(null);
  const clipMark = useMemo<ClipMark | null>(
    () =>
      clipSource !== null && clipSource.data === data && clipSource.rowIds === view.rowIds
        ? { kind: clipSource.kind, range: clipSource.range }
        : null,
    [clipSource, data, view.rowIds]
  );
  const cancelClipMark = useCallback(() => setClipSource(null), []);

  const selectionRange = useMemo(
    () => (selection === null ? null : rangeBetween(selection.anchor, selection.focus)),
    [selection]
  );
  const selectedCount = selectionRange === null ? 0 : rangeArea(selectionRange);
  const isCellSelected = useCallback(
    (row: number, col: number) => selectionRange !== null && isInRange(selectionRange, row, col),
    [selectionRange]
  );

  // 選択を変更し、指している行の実体(行ID)を現在の並びから記録する
  const updateSelection = useCallback(
    (update: (old: GridSelection | null) => GridSelection | null) => {
      const rowIds = viewRowIdsRef.current;
      const stamp = (corner: SelectionCorner) =>
        corner.rowId === undefined ? { ...corner, rowId: rowIds[corner.row] } : corner;
      setSelection((old) => {
        const next = update(old);
        if (next === null || next === old) return next;
        return {
          ...next,
          anchor: stamp(next.anchor),
          focus: stamp(next.focus),
          active: stamp(next.active),
        };
      });
    },
    []
  );

  /**
   * 表示している行と列数を反映する（描画中に呼ぶ）。
   * 並び替え・フィルター・編集で行が移動した場合は、選択を同じ行へ追従させる
   */
  const followView = (
    rowIds: readonly string[],
    columnCount: number,
    isRowInData: (rowId: string) => boolean
  ) => {
    viewRowIdsRef.current = rowIds;
    const isSameView =
      columnCount === view.columnCount &&
      (rowIds === view.rowIds ||
        (rowIds.length === view.rowIds.length &&
          rowIds.every((rowId, index) => rowId === view.rowIds[index])));
    if (isSameView) return;
    setView({ rowIds, columnCount });
    setSelection(
      (old) =>
        old && followSelection(old, { prevRowIds: view.rowIds, rowIds, columnCount, isRowInData })
    );
  };

  // 選択を変えずに、アクティブセルへフォーカスを戻す
  const refocusActive = useCallback(
    () => updateSelection((old) => old && { ...old, request: { focus: true } }),
    [updateSelection]
  );

  // 直近の選択の操作でのアクティブセル。検索の開始位置に使う。
  // 並び替えなどで位置が変わっただけの場合は、操作とみなさないため値を変えない
  const request = selection?.request;
  const [operated, setOperated] = useState<{
    request: GridSelection["request"] | undefined;
    position: CellPosition | null;
  }>({ request: undefined, position: null });
  if (operated.request !== request) {
    setOperated({
      request,
      position: selection && { row: selection.active.row, col: selection.active.col },
    });
  }

  // 行・列の挿入/削除の後の表の位置で選択する（現在の表の行IDは記録しない）
  const selectInNextView = useCallback(
    ({ range, activeCol, rowIds, ...kind }: NextViewSelection) => {
      const anchor = { row: range.startRow, col: range.startCol, rowId: rowIds?.[0] };
      setSelection({
        ...kind,
        anchor,
        focus: { row: range.endRow, col: range.endCol, rowId: rowIds?.at(-1) },
        active: { ...anchor, col: activeCol },
        request: { focus: true, reveals: "active" },
      });
    },
    []
  );

  // 矩形を選択する（始点は左上）
  const selectRange = useCallback(
    (range: CellRange) => updateSelection(() => rangeSelection(range, { focus: true })),
    [updateSelection]
  );

  // 1セルを選択して、そこへフォーカスを移す
  const select = useCallback(
    (cell: CellPosition) =>
      updateSelection(() => singleSelection(cell, { focus: true, reveals: "focus" })),
    [updateSelection]
  );

  // 始点を保ったまま終点を動かす（選択が無ければ1セル）
  const extendTo = useCallback(
    (cell: CellPosition) =>
      updateSelection((old) => {
        const anchor = old?.anchor ?? cell;
        return {
          anchor,
          focus: cell,
          active: anchor,
          // 列(行)全体の選択は、横(縦)にだけ広げる間は全体の選択のままにする
          coversAllRows: old?.coversAllRows && cell.row === old.focus.row,
          coversAllColumns: old?.coversAllColumns && cell.col === old.focus.col,
          request: { focus: true, reveals: "focus" },
        };
      }),
    [updateSelection]
  );

  // 行全体を選択する。extend なら始点の行からその行まで。アクティブセルは始点の行の先頭
  const selectRows = useCallback(
    (row: number, columnCount: number, extend: boolean) =>
      updateSelection((old) => {
        const anchor = { row: extend && old ? old.anchor.row : row, col: 0 };
        return {
          anchor,
          focus: { row, col: columnCount - 1 },
          active: anchor,
          coversAllColumns: true,
          request: { focus: true },
        };
      }),
    [updateSelection]
  );

  // 列全体を選択する。フォーカスは列見出しに残す（F2などで列名を編集できるようにする）
  const selectColumns = useCallback(
    (col: number, rowCount: number, extend: boolean) =>
      updateSelection((old) => {
        const anchor = { row: 0, col: extend && old ? old.anchor.col : col };
        return {
          anchor,
          focus: { row: Math.max(rowCount - 1, 0), col },
          active: anchor,
          coversAllRows: true,
          request: { focus: false },
        };
      }),
    [updateSelection]
  );

  // 範囲を変えずにアクティブセルを動かす（範囲内の巡回）
  const moveActive = useCallback(
    (cell: CellPosition) =>
      updateSelection(
        (old) => old && { ...old, active: cell, request: { focus: true, reveals: "active" } }
      ),
    [updateSelection]
  );

  // アクティブセルを保ったまま表全体を選択する（スクロールはしない）
  const selectAll = useCallback(
    (rowCount: number, columnCount: number) =>
      updateSelection((old) => ({
        anchor: { row: 0, col: 0 },
        focus: { row: rowCount - 1, col: columnCount - 1 },
        active: old?.active ?? { row: 0, col: 0 },
        coversAllRows: true,
        coversAllColumns: true,
        request: { focus: true },
      })),
    [updateSelection]
  );

  // アクティブセル1つの選択に戻す
  const collapseToActive = useCallback(
    () =>
      updateSelection(
        (old) => old && singleSelection(old.active, { focus: true, reveals: "active" })
      ),
    [updateSelection]
  );

  // セルがDOMのフォーカスを受け取ったとき。アクティブセル以外ならそのセルを選択し直す
  const activateCell = useCallback(
    (row: number, col: number) =>
      updateSelection((old) =>
        old?.active.row === row && old.active.col === col
          ? old
          : singleSelection({ row, col }, { focus: false })
      ),
    [updateSelection]
  );

  // マウスダウン時のハンドラー（選択開始）
  const handleCellMouseDown = useCallback(
    (row: number, col: number) => {
      setIsSelecting(true);
      updateSelection(() => singleSelection({ row, col }, { focus: true, reveals: "focus" }));
    },
    [updateSelection]
  );

  // マウスエンター時のハンドラー（範囲選択）
  const handleCellMouseEnter = useCallback(
    (row: number, col: number) => {
      if (!isSelecting) return;
      updateSelection((old) => old && { ...old, focus: { row, col }, request: { focus: false } });
    },
    [isSelecting, updateSelection]
  );

  // マウスアップ時のハンドラー（選択終了）
  const handleCellMouseUp = useCallback(() => {
    setIsSelecting(false);
  }, []);

  // Shiftクリック時のハンドラー（始点を保ったまま範囲を広げる）
  const handleShiftClick = useCallback(
    (row: number, col: number) => extendTo({ row, col }),
    [extendTo]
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

  // 選択中のセルに一括で値を設定する（選択は残す）
  const handleBulkEdit = useCallback(
    (value: string) => {
      if (selectionRange === null) {
        return;
      }
      writeCells(toSelectionUpdates(value));
    },
    [selectionRange, toSelectionUpdates, writeCells]
  );

  // 選択中のセルをクリップボードへ書き込み、その範囲に目印を付ける。書き込めた場合は true
  const copySelection = useCallback(
    async (kind: ClipMark["kind"]): Promise<boolean> => {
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
        setClipSource({ kind, range: selectionRange, text, data, rowIds: view.rowIds });
        const count = String(rangeArea(selectionRange));
        onNotice?.(
          kind === "cut"
            ? `${count} セルを切り取りました（貼り付けると移動します。Esc で取り消し）`
            : `${count} セルをコピーしました`
        );
        return true;
      } catch (err) {
        console.error("クリップボードへのコピーに失敗しました:", err);
        onNotice?.("コピーできませんでした");
        return false;
      }
    },
    [selectionRange, data, view.rowIds, viewToDataIndex, onNotice]
  );

  // 選択中のセルをコピー
  const handleCopy = useCallback(async () => {
    await copySelection("copy");
  }, [copySelection]);

  // 選択中の全セルを1回の書き込みで空にする（選択は残す）
  const clearSelectedValues = useCallback(() => {
    if (selectionRange === null) {
      return;
    }
    writeCells(toSelectionUpdates(""));
  }, [selectionRange, toSelectionUpdates, writeCells]);

  // 切り取り。Excel と同じく、元のセルは貼り付けたときに空にする（貼り付けるまでは目印だけ）
  const handleCut = useCallback(async () => {
    await copySelection("cut");
  }, [copySelection]);

  /**
   * 選択範囲を、上（down）または左（right）の値で埋める（Excel の Ctrl+D / Ctrl+R）。
   * 1行（1列）だけの選択ではすぐ上の行（左の列）の値を、複数行（複数列）では先頭の行（列）の値を写す
   */
  const fillFromNeighbor = useCallback(
    (direction: "down" | "right") => {
      if (selectionRange === null) {
        return;
      }
      const { startRow, endRow, startCol, endCol } = selectionRange;
      const valueAt = (row: number, col: number) => {
        const dataRow = viewToDataIndex(row);
        const value = dataRow === undefined ? undefined : data[dataRow]?.[`col${col}`];
        return typeof value === "string" ? value : "";
      };
      const vertical = direction === "down";
      const isSingle = vertical ? startRow === endRow : startCol === endCol;
      const first = vertical ? startRow : startCol;
      const source = isSingle ? first - 1 : first;
      if (source < 0) {
        return;
      }
      const updates: CellUpdate[] = [];
      for (let row = vertical ? source + 1 : startRow; row <= endRow; row++) {
        const dataRow = viewToDataIndex(row);
        if (dataRow === undefined) continue;
        for (let col = vertical ? startCol : source + 1; col <= endCol; col++) {
          const value = vertical ? valueAt(source, col) : valueAt(row, source);
          updates.push({ rowIdx: dataRow, colIdx: col, value });
        }
      }
      if (updates.length > 0) {
        writeCells(updates);
      }
    },
    [selectionRange, data, viewToDataIndex, writeCells]
  );

  // クリップボードの内容 text を選択範囲に貼り付ける
  const pasteText = (text: string) => {
    if (selectionRange === null) {
      return;
    }
    const rows = parseTsv(text);
    if (rows.length === 0) {
      onNotice?.("貼り付ける内容がありません");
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
    // 切り取った内容の貼り付けなら、同じ書き込みで元のセル（貼り付け先と重ならないもの）を空にする
    const cutRange =
      clipMark?.kind === "cut" && isSameClipboardText(clipSource?.text, text)
        ? clipMark.range
        : null;
    if (cutRange !== null) {
      const written = new Set(cellUpdates.map((cell) => `${cell.rowIdx},${cell.colIdx}`));
      for (let row = cutRange.startRow; row <= cutRange.endRow; row++) {
        const dataRow = viewToDataIndex(row);
        if (dataRow === undefined) continue;
        for (let col = cutRange.startCol; col <= cutRange.endCol; col++) {
          if (!written.has(`${dataRow},${col}`)) {
            cellUpdates.push({ rowIdx: dataRow, colIdx: col, value: "" });
          }
        }
      }
      setClipSource(null);
    }
    writeCells(cellUpdates, { expand: true });

    // 貼り付けた範囲を選択する
    selectRange({
      startRow: minRow,
      endRow: minRow + height - 1,
      startCol: minCol,
      endCol: minCol + width - 1,
    });
  };

  // 読み取りを待つ間に表が変わっても古い内容で書き戻さないよう、貼り付けは最新の状態に対して行う。
  // 表が作り直されていたら（外部の変更など）何もしない（モデル: formal/quint/normalSync.qnt）
  const pasteTextRef = useRef<((text: string) => void) | null>(null);
  useEffect(() => {
    pasteTextRef.current = pasteText;
  });
  useEffect(
    () => () => {
      pasteTextRef.current = null;
    },
    []
  );

  // クリップボードからペースト
  const handlePaste = useCallback(async () => {
    if (selectionRange === null) {
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      pasteTextRef.current?.(text);
    } catch (err) {
      console.error("クリップボードからの読み取りに失敗しました:", err);
      onNotice?.("貼り付けできませんでした");
    }
  }, [selectionRange, onNotice]);

  // 選択をクリア
  const clearSelection = useCallback(() => {
    setSelection(null);
  }, []);

  return {
    isDragging: isSelecting,
    followView,
    refocusActive,
    operatedPosition: operated.position,
    selection,
    select,
    extendTo,
    moveActive,
    selectAll,
    selectRows,
    selectColumns,
    selectInNextView,
    collapseToActive,
    activateCell,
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
    clipMark,
    cancelClipMark,
    fillFromNeighbor,
    clearSelectedValues,
    handlePaste,
    clearSelection,
  };
};
