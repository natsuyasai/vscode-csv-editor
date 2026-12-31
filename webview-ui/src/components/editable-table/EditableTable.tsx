import {
  flexRender,
  useTable,
  ColumnDef,
  SortingState,
  ColumnFiltersState,
  Updater,
} from "@tanstack/react-table";
import { defaultRangeExtractor, useVirtualizer, type Range } from "@tanstack/react-virtual";
import { VscodeDivider } from "@vscode-elements/react-elements";
import {
  Dispatch,
  FC,
  SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { DndProvider } from "react-dnd";
import { HTML5Backend } from "react-dnd-html5-backend";
import { useActiveCellView } from "@/hooks/useActiveCellView";
import { useAutoFill } from "@/hooks/useAutoFill";
import { useCellSelection } from "@/hooks/useCellSelection";
import { useColumnAlignment } from "@/hooks/useColumnAlignment";
import { useColumnAutoFit } from "@/hooks/useColumnAutoFit";
import { useColumnResize } from "@/hooks/useColumnResize";
import { useContextMenus } from "@/hooks/useContextMenus";
import { useDragSelectionScroll } from "@/hooks/useDragSelectionScroll";
import { useGridNavigation, type AfterEditMove } from "@/hooks/useGridNavigation";
import { useHeaderAction } from "@/hooks/useHeaderAction";
import { useHeaderEditing } from "@/hooks/useHeaderEditing";
import { KeyboardShortcut, useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { useRowColumnOperations } from "@/hooks/useRowColumnOperations";
import { useRowResize } from "@/hooks/useRowResize";
import { useRowsKeptByFilter } from "@/hooks/useRowsKeptByFilter";
import { useStructureSettings, type SavedSettings } from "@/hooks/useStructureSettings";
import { useTableSearch } from "@/hooks/useTableSearch";
import { useUpdateCsvArray, type StructureSettings } from "@/hooks/useUpdateCsvArray";
import { ROW_ID_KEY, ROW_IDX_KEY, RowSizeType } from "@/types";
import { remapColumnIds } from "@/utilities/columnIdRemap";
import type { CellPosition } from "@/utilities/gridSelection";
import { remapOnMove, shiftOnDelete, shiftOnInsert } from "@/utilities/indexKeyRemap";
import { isOutsideTableNavigation } from "@/utilities/keyboardTarget";
import { rowIndexWidth } from "@/utilities/rowIndexWidth";
import { PortalManager } from "../common/PortalManager";
import { TextInputDialog } from "../common/TextInputDialog";
import { Header } from "../header/Header";
import { StatusBar } from "../status-bar/StatusBar";
import { EditableCell } from "../table-cell/EditableCell";
import { RowIndexCell } from "../table-cell/RowIndexCell";
import { FilterInput } from "../table-header/FilterInput";
import { HeaderCell } from "../table-header/HeaderCell";
import { cellSortFn } from "./cellSortFn";
import tableStyles from "./EditableTable.module.scss";
import { buildRowData } from "./rowData";
import {
  createRowIndexMapper,
  identityRowIndexMapper,
  type RowIndexMapper,
} from "./rowIndexMapper";
import { editableTableFeatures, type EditableTableFeatures } from "./tableFeatures";
import { TableNotice } from "./TableNotice";
import type { EditableTableProps, RowData } from "./types";

// データの正本は csvArray で、編集は常に updateCells 等のコールバック経由で行うため、
// useCellSelection の setData フォールバック（履歴管理なし）は使われない
const noopSetData: Dispatch<SetStateAction<RowData[]>> = () => {};

/** コピー・貼り付けの結果を表の下に表示しておく時間 */
const STATUS_MESSAGE_MS = 4000;

export const EditableTable: FC<EditableTableProps> = ({
  csvArray,
  theme,
  setCSVArray,
  onApply,
  isLoading = false,
}) => {
  const { isIgnoreHeaderRow, rowSize, setIsIgnoreHeaderRow, setRowSize } = useHeaderAction();
  // 元に戻す・やり直しに合わせて付け替える設定。設定の hook は後で呼ぶため ref 経由で渡す
  const structureSettingsRef = useRef<StructureSettings<SavedSettings> | null>(null);
  const {
    createTable,
    insertRows: _insertRows,
    deleteRows: _deleteRows,
    insertCols: _insertCols,
    deleteCols: _deleteCols,
    updateCol: _updateCol,
    updateCell: _updateCell,
    updateCells: _updateCells,
    moveColumns: _moveColumnsRaw,
    moveRows: _moveRowsRaw,
    undo,
    redo,
    isEnabledUndo,
    isEnabledRedo,
  } = useUpdateCsvArray(csvArray, setCSVArray, isIgnoreHeaderRow, structureSettingsRef);

  const [rowHeight, setRowHeight] = useState(40);
  // TanStack Table用の行データ。csvArrayから導出し、状態としては二重に持たない
  const data = useMemo(
    () => buildRowData(csvArray, isIgnoreHeaderRow),
    [csvArray, isIgnoreHeaderRow]
  );
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);

  // rowSizeが変更されたときにrowHeightを更新
  useEffect(() => {
    const heights: Record<RowSizeType, number> = {
      "small": 30,
      "normal": 40,
      "large": 80,
      "extra large": 120,
    };
    setRowHeight(heights[rowSize]);
  }, [rowSize]);

  // 行のリサイズ機能
  const {
    rowHeights,
    updateRowHeights,
    getRowHeight,
    setRowHeight: _setIndividualRowHeight,
    startResize,
    handleResize,
    endResize,
    onRowInserted,
    onRowDeleted,
    onRowMoved,
  } = useRowResize(rowHeight);

  // 列のリサイズ機能
  const {
    columnWidths,
    updateColumnWidths,
    getColumnWidth,
    setColumnWidth: _setIndividualColumnWidth,
    startResize: startColumnResize,
    handleResize: handleColumnResize,
    endResize: endColumnResize,
    onColumnInserted,
    onColumnDeleted,
    onColumnMoved,
  } = useColumnResize(150); // デフォルトの列幅は150px

  // 表示位置(ソート・フィルター後の並び)とデータ位置の変換。
  // table は選択状態などの後に生成されるため、最新の変換器を ref 経由で参照する。
  const rowIndexMapperRef = useRef<RowIndexMapper>(identityRowIndexMapper);
  const viewToDataIndex = useCallback(
    (viewIndex: number) => rowIndexMapperRef.current.toDataIndex(viewIndex),
    []
  );

  // 追加した行は、フィルターの条件を変えるまで表示する
  const { filterFn, keepRows, releaseKeptRows } = useRowsKeptByFilter();
  const writeCells = (...args: Parameters<typeof _updateCells>) => keepRows(_updateCells(...args));
  const handleColumnFiltersChange = useCallback(
    (updater: Updater<ColumnFiltersState>) => {
      releaseKeptRows();
      setColumnFilters(updater);
    },
    [releaseKeptRows]
  );

  // コピー・貼り付けの結果を表の下に数秒だけ表示する
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showStatusMessage = useCallback((message: string) => {
    if (statusTimerRef.current !== null) {
      clearTimeout(statusTimerRef.current);
    }
    setStatusMessage(message);
    statusTimerRef.current = setTimeout(() => setStatusMessage(null), STATUS_MESSAGE_MS);
  }, []);
  useEffect(
    () => () => {
      if (statusTimerRef.current !== null) {
        clearTimeout(statusTimerRef.current);
      }
    },
    []
  );

  // セル選択機能
  const {
    isDragging,
    followView,
    refocusActive,
    operatedPosition,
    selectRange,
    selection,
    selectionRange,
    selectedCount,
    isCellSelected,
    select,
    extendTo,
    moveActive,
    selectAll,
    selectRows,
    selectColumns,
    selectInNextView,
    collapseToActive,
    activateCell,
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
  } = useCellSelection(data, noopSetData, writeCells, viewToDataIndex, showStatusMessage);

  const activeCell = selection?.active ?? null;
  // セル編集後の移動は表の行数が必要なため後で設定し、セルへは ref 経由で渡す
  const moveAfterEditRef = useRef<((from: CellPosition, move: AfterEditMove) => void) | null>(null);
  // ドラッグの自動スクロールも表の行数が必要なため、同じく ref 経由で渡す
  const adjustDraggedCellRef = useRef<((cell: CellPosition) => CellPosition) | null>(null);

  const [showFilters, setShowFilters] = useState(false);
  // 行番号・列見出しで選んだ行・列全体の選択
  const isRowSelection = selection?.coversAllColumns === true;
  const isColumnSelection = selection?.coversAllRows === true;
  const selectedColumnIndex = isColumnSelection ? (selectionRange?.startCol ?? null) : null;
  const [focusedColumnIndex, setFocusedColumnIndex] = useState<number | null>(null);

  // オートフィル機能。選択範囲全体を元にし、フィル後は広げた範囲を選択する
  const {
    isFilling,
    handleFillStart,
    handleFillMove,
    handleFillEnd,
    handleFillDoubleClick,
    isInFillRange,
  } = useAutoFill(data, _updateCells, viewToDataIndex, selectionRange, selectRange);

  // 列の配置調整機能
  const {
    columnAlignments,
    updateColumnAlignments,
    handleAlignmentChange,
    getCurrentAlignment,
    getColumnAlignment,
    onColumnInserted: onAlignmentColumnInserted,
    onColumnDeleted: onAlignmentColumnDeleted,
    onColumnMoved: onAlignmentColumnMoved,
  } = useColumnAlignment(
    selectedColumnIndex,
    isColumnSelection ? (selectionRange?.endCol ?? null) : null
  );

  // 列・行の挿入/削除/移動に合わせて、インデックスをキーにした設定（列幅・文字寄せ・行の高さ）を付け替える (#86)
  // 範囲外の指定は元の操作が何もしないため、付け替えも行わない
  const dataRowCount = isIgnoreHeaderRow ? csvArray.length : Math.max(csvArray.length - 1, 0);
  const columnCount = csvArray[0]?.length ?? 0;

  // ソートと列フィルターは列ID（col + 列インデックス）で持つため、同じ列に付いたままになるよう付け替える
  const remapSortAndFilters = useCallback(
    (remap: (keys: Map<number, true>) => Map<number, true>) => {
      setSorting((prev) => remapColumnIds(prev, remap) as SortingState);
      setColumnFilters((prev) => remapColumnIds(prev, remap) as ColumnFiltersState);
    },
    []
  );
  const insertColumnSettings = useCallback(
    (index: number) => {
      onColumnInserted(index);
      onAlignmentColumnInserted(index);
      remapSortAndFilters((keys) => shiftOnInsert(keys, index));
    },
    [onColumnInserted, onAlignmentColumnInserted, remapSortAndFilters]
  );
  const deleteColumnSettings = useCallback(
    (index: number) => {
      onColumnDeleted(index);
      onAlignmentColumnDeleted(index);
      remapSortAndFilters((keys) => shiftOnDelete(keys, index));
    },
    [onColumnDeleted, onAlignmentColumnDeleted, remapSortAndFilters]
  );

  // 元に戻す・やり直しでも、設定を同じ行・列に付いたままにする
  structureSettingsRef.current = useStructureSettings({
    headerOffset: isIgnoreHeaderRow ? 0 : 1,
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
  });

  // 選択範囲に対する行・列の挿入と削除
  const {
    addRows,
    insertRowsBySelection,
    deleteSelectedRows,
    addColumns,
    insertColumnsBySelection,
    deleteSelectedColumns,
  } = useRowColumnOperations({
    selectionRange,
    activeCell,
    isRowSelection,
    isColumnSelection,
    mapperRef: rowIndexMapperRef,
    dataRowCount,
    columnCount,
    insertRows: _insertRows,
    deleteRows: _deleteRows,
    insertCols: _insertCols,
    deleteCols: _deleteCols,
    onRowInserted,
    onRowDeleted,
    onColumnInserted: insertColumnSettings,
    onColumnDeleted: deleteColumnSettings,
    selectInNextView,
    keepRows,
  });

  const _moveRows = useCallback(
    (from: number, to: number) => {
      _moveRowsRaw(from, to);
      const isValid =
        from !== to && from >= 0 && to >= 0 && from < dataRowCount && to < dataRowCount;
      if (isValid) {
        onRowMoved(from, to);
      }
    },
    [_moveRowsRaw, onRowMoved, dataRowCount]
  );

  const _moveColumns = useCallback(
    (from: number, to: number) => {
      _moveColumnsRaw(from, to);
      const isValid = from !== to && from >= 0 && to >= 0 && from < columnCount && to < columnCount;
      if (isValid) {
        onColumnMoved(from, to);
        onAlignmentColumnMoved(from, to);
        remapSortAndFilters((keys) => remapOnMove(keys, from, to));
      }
    },
    [_moveColumnsRaw, onColumnMoved, onAlignmentColumnMoved, remapSortAndFilters, columnCount]
  );

  // ヘッダー行の無視を切り替えると、データ行の位置が1つずれる（ヘッダー行がデータ行の先頭になる/ならなくなる）
  const prevIsIgnoreHeaderRowRef = useRef(isIgnoreHeaderRow);
  useEffect(() => {
    if (prevIsIgnoreHeaderRowRef.current === isIgnoreHeaderRow) return;
    prevIsIgnoreHeaderRowRef.current = isIgnoreHeaderRow;
    if (isIgnoreHeaderRow) {
      onRowInserted(0);
    } else {
      onRowDeleted(0);
    }
  }, [isIgnoreHeaderRow, onRowInserted, onRowDeleted]);

  // コンテキストメニュー機能
  const {
    isRowContextMenuOpen,
    rowContextMenuProps,
    rowContextMenuRef,
    openRowContextMenu,
    handleSelectRowContextMenu,
    handleCloseRowContextMenu,
    isColumnContextMenuOpen,
    columnContextMenuProps,
    columnContextMenuRef,
    openColumnContextMenu,
    handleSelectColumnContextMenu,
    handleCloseColumnContextMenu,
  } = useContextMenus(
    // 右クリックした行・列を含む選択範囲が対象。位置は右クリックした行・列の前か後かだけを使う
    {
      deleteRow: () => deleteSelectedRows(),
      insertRow: (position) =>
        insertRowsBySelection(position > contextTargetRef.current ? "below" : "above"),
    },
    {
      deleteCol: () => deleteSelectedColumns(),
      insertCol: (position) =>
        insertColumnsBySelection(position > contextTargetRef.current ? "right" : "left"),
    }
  );
  /** 右クリックした行(データ位置)・列 */
  const contextTargetRef = useRef(0);
  /** 行のメニューをデータのセルから開いたか（列の操作も出す）。行番号から開いたら false */
  const [isCellContextMenu, setIsCellContextMenu] = useState(false);

  // 右クリックした行・列が選択範囲の外なら、その行・列を選択し直してからメニューを開く
  const handleRowContextMenu = (dataRowIndex: number, top: number, left: number) => {
    const viewRow = rowIndexMapperRef.current.toViewIndex(dataRowIndex) ?? dataRowIndex;
    // 列全体の選択は行の選択ではないため、右クリックした行を選び直す
    if (
      selectionRange === null ||
      (isColumnSelection && !isRowSelection) ||
      viewRow < selectionRange.startRow ||
      viewRow > selectionRange.endRow
    ) {
      selectRows(viewRow, columnCount, false);
    }
    contextTargetRef.current = dataRowIndex;
    setIsCellContextMenu(false);
    openRowContextMenu(dataRowIndex, top, left);
  };
  // データのセルの右クリック: 選択範囲の外ならそのセルを選択し直し、選択範囲の行を対象にメニューを開く
  const handleDataCellContextMenu = (
    dataRowIndex: number,
    viewRow: number,
    col: number,
    top: number,
    left: number
  ) => {
    if (!isCellSelected(viewRow, col)) {
      select({ row: viewRow, col });
    }
    contextTargetRef.current = dataRowIndex;
    setIsCellContextMenu(true);
    openRowContextMenu(dataRowIndex, top, left);
  };
  const handleColumnContextMenu = (col: number, top: number, left: number) => {
    if (!isColumnInSelection(col) || (isRowSelection && !isColumnSelection)) {
      selectColumn(col, false);
    }
    contextTargetRef.current = col;
    openColumnContextMenu(col, top, left);
  };

  // ヘッダー編集機能
  const {
    editingHeaderIndex,
    editingHeaderValue,
    startEditing,
    finishEditing,
    cancelEditing,
    changeEditingValue,
  } = useHeaderEditing(_updateCol);

  // ソート・フィルター適用中は表示順とデータ順が異なるため、行のドラッグ&ドロップによる並び替えを無効にする
  const isRowReorderDisabled = sorting.length > 0 || columnFilters.length > 0;

  // 行のドラッグ&ドロップハンドラー
  // _moveRows は毎レンダリングで新しくなるため ref 経由で参照し、handleRowReorder の参照を安定させる。
  // 参照が変わると columns が再生成され行番号セルが再マウントされて、
  // mousedown〜mouseup の間に再レンダリングが起きた場合にクリックが失われる。
  const moveRowsRef = useRef(_moveRows);
  useEffect(() => {
    moveRowsRef.current = _moveRows;
  });
  const handleRowReorder = useCallback(
    (sourceIndex: number, targetIndex: number) => {
      if (isRowReorderDisabled || sourceIndex === targetIndex) return;
      moveRowsRef.current(sourceIndex, targetIndex);
    },
    [isRowReorderDisabled]
  );

  // 列のドラッグ&ドロップハンドラー
  const handleColumnReorder = useCallback(
    (sourceIndex: number, targetIndex: number) => {
      if (sourceIndex === targetIndex) return;
      _moveColumns(sourceIndex, targetIndex);
    },
    [_moveColumns]
  );

  // 列定義を生成。データ行の編集では作り直さないよう、ヘッダー行(列構成)だけに依存させる
  const headerRow: readonly string[] | undefined = csvArray[0];
  // 行番号列の幅は桁数が変わるときだけ変わる
  const indexColumnWidth = rowIndexWidth(dataRowCount);
  const columns = useMemo((): ColumnDef<EditableTableFeatures, RowData>[] => {
    if (headerRow === undefined || headerRow.length === 0) {
      return [];
    }

    const cols: ColumnDef<EditableTableFeatures, RowData>[] = [
      {
        id: ROW_IDX_KEY,
        accessorKey: ROW_IDX_KEY,
        header: "",
        size: indexColumnWidth,
        enableResizing: false,
        enableSorting: false,
        cell: (props) => {
          const rowIndex = props.row.index;
          const viewRowIndex = props.table.options.meta?.getViewRowIndex?.(rowIndex) ?? rowIndex;
          const isSelected = props.table.options.meta?.isRowInSelection?.(viewRowIndex) ?? false;
          const onSelect = (e?: { shiftKey: boolean }) => {
            selectRows(viewRowIndex, headerRow.length, e?.shiftKey ?? false);
          };
          const onContextMenu = (e: React.MouseEvent, rowIdx: number) => {
            props.table.options.meta?.openRowContextMenu?.(rowIdx, e.clientY, e.clientX);
          };

          return (
            <RowIndexCell
              {...props}
              isSelected={isSelected}
              onSelect={onSelect}
              rowIndex={rowIndex}
              isDragDisabled={isRowReorderDisabled}
              onRowReorder={handleRowReorder}
              onContextMenu={onContextMenu}
              onRowResizeStart={startResize}
              onRowResize={handleResize}
              onRowResizeEnd={endResize}
            />
          );
        },
      },
    ];

    headerRow.forEach((header, index) => {
      cols.push({
        id: `col${index}`,
        accessorKey: `col${index}`,
        header: isIgnoreHeaderRow ? "" : header,
        enableResizing: true,
        enableSorting: true,
        sortFn: cellSortFn,
        filterFn,
        cell: EditableCell,
        size: getColumnWidth(index),
      });
    });

    return cols;
  }, [
    headerRow,
    isIgnoreHeaderRow,
    handleRowReorder,
    isRowReorderDisabled,
    selectRows,
    filterFn,
    startResize,
    handleResize,
    endResize,
    getColumnWidth,
    indexColumnWidth,
  ]);

  /** フィルター入力欄の名前に使う列名（列名が空・ヘッダーなしなら列の番号） */
  const filterColumnName = (columnId: string) => {
    const index = Number(columnId.replace("col", ""));
    const name = isIgnoreHeaderRow ? "" : (headerRow[index] ?? "");
    return name !== "" ? name : String(index + 1);
  };

  // 検索結果は table の行データから導出するため、ref 経由で参照する
  const searchHighlightRef = useRef<ReturnType<typeof useTableSearch>["getHighlight"]>(
    () => undefined
  );

  // TanStack Tableのインスタンスを作成
  const table = useTable({
    features: editableTableFeatures,
    data,
    columns,
    // 行IDを行のキーにして、行の追加・削除・編集でも他の行を作り直さない
    getRowId: (row) => row[ROW_ID_KEY],
    state: {
      sorting,
      columnFilters,
    },
    onSortingChange: setSorting,
    onColumnFiltersChange: handleColumnFiltersChange,
    meta: {
      updateData: (rowIndex: number, columnId: string, value: string) => {
        // columnIdから列インデックスを取得（例: "col0" -> 0）
        const colIndex = parseInt(columnId.replace("col", ""));
        _updateCell(rowIndex, colIndex, value);
      },
      openRowContextMenu: (rowIndex, top, left) => handleRowContextMenu(rowIndex, top, left),
      isRowInSelection: (row) =>
        selectionRange !== null && row >= selectionRange.startRow && row <= selectionRange.endRow,
      isCellSelected,
      selectedCount,
      focusedCell: activeCell,
      activateCell,
      // moveAfterEdit は表の行数が分かる後で定義する
      moveAfterEdit: (row, col, move) => moveAfterEditRef.current?.({ row, col }, move),
      clearSelection,
      handleCellMouseDown,
      // 自動スクロール中は、動かしている向きのマウスの下のセルを使わない
      handleCellMouseEnter: (row, col) => {
        const cell = adjustDraggedCellRef.current?.({ row, col }) ?? { row, col };
        handleCellMouseEnter(cell.row, cell.col);
      },
      handleCellMouseUp,
      handleShiftClick,
      applyValueToSelectedCells: handleBulkEdit,
      // オートフィル関連
      isFilling,
      isInFillRange,
      handleFillStart,
      handleFillMove,
      handleFillEnd,
      handleFillDoubleClick,
      fillHandleCell: selectionRange && {
        row: selectionRange.endRow,
        col: selectionRange.endCol,
      },
      // コピー・切り取りをした範囲（点線の枠で示す）
      clipMark,
      // 行の高さ取得
      getRowHeight,
      // 行の表示位置取得
      getViewRowIndex: (dataRowIndex: number) =>
        rowIndexMapperRef.current.toViewIndex(dataRowIndex) ?? dataRowIndex,
      getSearchHighlight: (row: number, col: number) => searchHighlightRef.current(row, col),
    },
  });

  // 表示行(ソート・フィルター後)から変換器を更新する
  const viewRows = table.getRowModel().rows;
  const rowIndexMapper = useMemo(() => createRowIndexMapper(viewRows), [viewRows]);
  rowIndexMapperRef.current = rowIndexMapper;
  // 選択は表示位置で持つため、行の移動に追従させる
  const viewRowIds = useMemo(() => viewRows.map((row) => row.id), [viewRows]);
  followView(viewRowIds, columnCount, (rowId) => data.some((row) => row[ROW_ID_KEY] === rowId));

  // 仮想スクロールのための参照
  const tableContainerRef = useRef<HTMLDivElement>(null);
  // ヘッダーツールバー領域の参照（列選択解除の対象外にするため）
  const headerWrapperRef = useRef<HTMLDivElement>(null);

  // 固定ヘッダー（列見出し・フィルター行）の高さを測るための参照
  const theadRef = useRef<HTMLTableSectionElement>(null);

  // アクティブセルの行は画面外でも描画し、フォーカスが失われないようにする
  const activeRowIndex = activeCell?.row;
  const extractRows = useCallback(
    (range: Range) => {
      const indexes = defaultRangeExtractor(range);
      if (
        activeRowIndex !== undefined &&
        activeRowIndex < range.count &&
        !indexes.includes(activeRowIndex)
      ) {
        indexes.push(activeRowIndex);
        indexes.sort((a, b) => a - b);
      }
      return indexes;
    },
    [activeRowIndex]
  );

  // 行の仮想化
  // 行の高さは行の実体(データ位置)に紐づくため、表示位置からデータ位置へ変換して取得する
  const rowVirtualizer = useVirtualizer({
    count: viewRows.length,
    getScrollElement: () => tableContainerRef.current,
    estimateSize: (index) => getRowHeight(viewRows[index]?.index ?? index),
    overscan: 10,
    rangeExtractor: extractRows,
    // 固定ヘッダーの高さだけ表示領域が狭いため、下端に合わせるスクロールはその分多く進める
    scrollPaddingEnd: theadRef.current?.offsetHeight ?? 0,
  });

  // 表示位置の行へスクロール（個別の行高さは仮想スクローラが反映する）
  const scrollToViewRow = useCallback(
    (viewRowIdx: number) => {
      rowVirtualizer.scrollToIndex(viewRowIdx, { align: "auto" });
    },
    [rowVirtualizer]
  );

  // 選択の変化に合わせたスクロールとフォーカス。検索の一致へのスクロールにも使う
  const { revealCell, focusCell } = useActiveCellView({
    selection,
    containerRef: tableContainerRef,
    scrollToRow: scrollToViewRow,
    stickyWidth: indexColumnWidth,
    getColumnWidth,
  });

  // 検索対象は表示中（ソート・フィルター後）の行
  const searchTargetRows = useMemo(() => viewRows.map((row) => row.original), [viewRows]);

  // 検索・置換機能
  const {
    searchOpen,
    replaceRequested,
    options: searchMatchOptions,
    setOptions: setSearchMatchOptions,
    matchedItemPositions,
    searchedSelectedItemIdx,
    statusMessage: searchStatusMessage,
    getHighlight: getSearchHighlight,
    handleSearch,
    handleNextSearch,
    handlePreviousSearch,
    handleReplace,
    handleReplaceAll,
    handleCloseSearch,
    openSearch,
  } = useTableSearch(searchTargetRows, (row, col) => revealCell({ row, col }), {
    startPosition: operatedPosition,
    columnCount,
    onClose: (match) => {
      // 現在の一致を選択する。移動しない場合は元のセルへフォーカスを戻す
      if (match) {
        handleCellMouseDown(match.rowIdx, match.colIdx);
        handleCellMouseUp();
      } else {
        refocusActive();
      }
    },
    onReplaceCells: (cells) => {
      _updateCells(
        cells.flatMap((cell) => {
          const rowIdx = viewToDataIndex(cell.rowIdx);
          return rowIdx === undefined ? [] : [{ ...cell, rowIdx }];
        })
      );
    },
  });
  searchHighlightRef.current = getSearchHighlight;


  // rowHeightまたは個別の行の高さが変更されたときにvirtualizerを再計算
  useEffect(() => {
    rowVirtualizer.measure();
  }, [rowHeight, rowHeights, rowVirtualizer]);

  function setRowSizeFromHeader(size: RowSizeType) {
    // rowSizeを設定すると、useEffectでrowHeightが自動的に更新される
    setRowSize(size);
  }

  // 作成した表は、設定にかかわらず1行目をヘッダーとして扱う
  const handleCreateTable = () => {
    setIsIgnoreHeaderRow(false);
    createTable();
  };

  // 表示する行がないときの案内
  const renderNotice = () => {
    if (isLoading) {
      return null;
    }
    if (columnCount === 0) {
      return (
        <TableNotice
          message="このファイルは空です"
          actionLabel="表を作成"
          onAction={handleCreateTable}
        />
      );
    }
    if (data.length === 0) {
      return <TableNotice message="データ行がありません" />;
    }
    if (viewRows.length === 0) {
      return <TableNotice message="条件に一致する行がありません" />;
    }
    return null;
  };

  const handleApply = useCallback(() => {
    onApply();
  }, [onApply]);

  const handleToggleFilters = useCallback(() => {
    setShowFilters(!showFilters);
  }, [showFilters]);

  const handleClearFilters = useCallback(() => {
    handleColumnFiltersChange([]);
  }, [handleColumnFiltersChange]);

  // ツールバーから操作した後は、キー操作を続けられるようにアクティブセルへフォーカスを戻す
  const handleCopyWrapper = useCallback(() => {
    void handleCopy().then(refocusActive);
  }, [handleCopy, refocusActive]);

  const handlePasteWrapper = useCallback(() => {
    void handlePaste().then(refocusActive);
  }, [handlePaste, refocusActive]);

  /**
   * 右クリックメニューの項目のうち、行・列のどちらのメニューにも共通するもの
   * （切り取り・コピー・貼り付け・値のクリアと、セルのメニューからの列の操作）。処理したら true
   */
  const handleCommonMenuSelect = (value: string): boolean => {
    switch (value) {
      case "cut":
        void handleCut().then(refocusActive);
        return true;
      case "copy":
        handleCopyWrapper();
        return true;
      case "paste":
        handlePasteWrapper();
        return true;
      case "clear":
        clearSelectedValues();
        return true;
      case "insertColLeft":
        insertColumnsBySelection("left");
        return true;
      case "insertColRight":
        insertColumnsBySelection("right");
        return true;
      case "deleteCol":
        deleteSelectedColumns();
        return true;
      default:
        return false;
    }
  };
  const selectRowMenuItem = (value: string) => {
    if (handleCommonMenuSelect(value)) {
      handleCloseRowContextMenu();
    } else {
      handleSelectRowContextMenu(value);
    }
  };
  const selectColumnMenuItem = (value: string) => {
    if (handleCommonMenuSelect(value)) {
      handleCloseColumnContextMenu();
    } else {
      handleSelectColumnContextMenu(value);
    }
  };

  // Ctrl/Cmd + +: 列を選択していれば左に列を、それ以外は選択範囲の上に行を挿入する（Excel と同じ）
  const handleShortcutInsert = useCallback(() => {
    if (isColumnSelection && !isRowSelection) {
      insertColumnsBySelection("left");
    } else {
      insertRowsBySelection("above");
    }
  }, [isColumnSelection, isRowSelection, insertColumnsBySelection, insertRowsBySelection]);

  // コンテキストメニュー外クリック時にメニューを閉じる
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;

      // 行コンテキストメニューが開いている場合
      if (isRowContextMenuOpen) {
        const menuElement = rowContextMenuRef.current;
        if (menuElement && !menuElement.contains(target)) {
          handleCloseRowContextMenu();
        }
      }

      // 列コンテキストメニューが開いている場合
      if (isColumnContextMenuOpen) {
        const menuElement = columnContextMenuRef.current;
        if (menuElement && !menuElement.contains(target)) {
          handleCloseColumnContextMenu();
        }
      }

    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [
    isRowContextMenuOpen,
    isColumnContextMenuOpen,
    rowContextMenuRef,
    columnContextMenuRef,
    handleCloseRowContextMenu,
    handleCloseColumnContextMenu,
  ]);

  // キーボードショートカット（Ctrl/Cmd+Z、Ctrl/Cmd+Shift+Z、Ctrl/Cmd+Y、Ctrl/Cmd+F、Ctrl/Cmd+H、Ctrl/Cmd+C/X/V、Delete）
  // 入力欄(セル編集・検索・フィルター・ヘッダー編集)では標準のテキスト操作を優先する。
  // 検索(Ctrl/Cmd+F)と置換(Ctrl/Cmd+H)は入力中でも動作させる。開いた後の操作は Search が処理する。
  // Ctrl/Cmd+Shift+D: 列を選択していれば列、それ以外は選択範囲の行を削除する
  const handleShortcutDelete = useCallback(() => {
    setFocusedColumnIndex(null);
    if (isColumnSelection && !isRowSelection) {
      deleteSelectedColumns();
    } else {
      deleteSelectedRows();
    }
  }, [isColumnSelection, isRowSelection, deleteSelectedColumns, deleteSelectedRows]);

  // 表の移動キーと同じく、入力欄・ツールバー・検索欄・ダイアログ・メニューの中では
  // 選択中のセルへのコピー・切り取り・貼り付け・削除をしない。
  // 列見出しでは、その列を選択している場合だけ働く
  const isTableOperationTarget = useCallback(
    (event: KeyboardEvent) => {
      if (isOutsideTableNavigation(event)) return false;
      const header = event.target instanceof Element ? event.target.closest("th") : null;
      if (header === null) return true;
      const col = Number(header.dataset.colIndex);
      return (
        isColumnSelection &&
        selectionRange !== null &&
        col >= selectionRange.startCol &&
        col <= selectionRange.endCol
      );
    },
    [isColumnSelection, selectionRange]
  );

  const tableShortcuts = useMemo<KeyboardShortcut[]>(
    () => [
      {
        key: "z",
        mod: true,
        shift: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        handler: () => redo(),
      },
      {
        key: "z",
        mod: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        handler: () => undo(),
      },
      {
        key: "y",
        mod: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        handler: () => redo(),
      },
      { key: "f", mod: true, preventDefault: true, handler: () => openSearch() },
      { key: "h", mod: true, preventDefault: true, handler: () => openSearch(true) },
      // フィルター行の切り替えは入力中でも動作させる(テキスト編集の標準動作と衝突しない)
      { key: "h", mod: true, shift: true, preventDefault: true, handler: handleToggleFilters },
      {
        key: "d",
        mod: true,
        shift: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        handler: handleShortcutDelete,
      },
      // Ctrl/Cmd + +（Shift 付き・テンキー・= のどれでも）で挿入、Ctrl/Cmd + - で削除（Excel と同じ）
      ...(["+", "="] as const).flatMap((key) =>
        [true, false].map((shift) => ({
          key,
          mod: true,
          shift,
          ignoreWhenEditing: true,
          preventDefault: true,
          handler: handleShortcutInsert,
        }))
      ),
      {
        key: "-",
        mod: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        handler: handleShortcutDelete,
      },
      {
        key: "i",
        mod: true,
        shift: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        handler: () => insertRowsBySelection("above"),
      },
      {
        key: "b",
        mod: true,
        shift: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        handler: () => insertRowsBySelection("below"),
      },
      {
        key: "l",
        mod: true,
        shift: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        handler: () => insertColumnsBySelection("left"),
      },
      {
        key: "r",
        mod: true,
        shift: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        handler: () => insertColumnsBySelection("right"),
      },
      {
        key: "c",
        mod: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        condition: isTableOperationTarget,
        handler: () => {
          handleCopy().catch(() => {});
        },
      },
      {
        key: "x",
        mod: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        condition: isTableOperationTarget,
        handler: () => {
          handleCut().catch(() => {});
        },
      },
      {
        key: "Delete",
        ignoreWhenEditing: true,
        preventDefault: true,
        condition: isTableOperationTarget,
        handler: clearSelectedValues,
      },
      // Ctrl/Cmd+D・Ctrl/Cmd+R: 上・左のセルの値で埋める（Excel と同じ）
      {
        key: "d",
        mod: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        condition: isTableOperationTarget,
        handler: () => fillFromNeighbor("down"),
      },
      {
        key: "r",
        mod: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        condition: isTableOperationTarget,
        handler: () => fillFromNeighbor("right"),
      },
      // Esc: コピー・切り取りの目印を消す（切り取りは取り消される）。ほかの Esc の動作は止めない
      {
        key: "Escape",
        ignoreWhenEditing: true,
        condition: () => clipMark !== null,
        handler: cancelClipMark,
      },
      {
        key: "v",
        mod: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        condition: isTableOperationTarget,
        handler: () => {
          handlePaste().catch(() => {});
        },
      },
    ],
    [
      undo,
      redo,
      openSearch,
      handleCopy,
      handleCut,
      clearSelectedValues,
      fillFromNeighbor,
      clipMark,
      cancelClipMark,
      isTableOperationTarget,
      handlePaste,
      handleToggleFilters,
      handleShortcutDelete,
      handleShortcutInsert,
      insertRowsBySelection,
      insertColumnsBySelection,
    ]
  );
  useKeyboardShortcuts({ shortcuts: tableShortcuts });

  // オートフィルのmouseupイベント
  useEffect(() => {
    const handleMouseUp = () => {
      if (isFilling) {
        handleFillEnd();
      }
    };

    document.addEventListener("mouseup", handleMouseUp);
    return () => {
      document.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isFilling, handleFillEnd]);

  // ドラッグ選択中に表の端へ来たら自動でスクロールする
  const adjustDraggedCell = useDragSelectionScroll({
    containerRef: tableContainerRef,
    headerRef: theadRef,
    stickyWidth: indexColumnWidth,
    isDragging,
    focus: selection?.focus ?? null,
    size: { rowCount: viewRows.length, columnCount },
    extendDrag: handleCellMouseEnter,
    revealCell,
  });
  useEffect(() => {
    adjustDraggedCellRef.current = adjustDraggedCell;
  }, [adjustDraggedCell]);

  const autoFitColumn = useColumnAutoFit(tableContainerRef, _setIndividualColumnWidth);

  // キー操作での移動と範囲選択
  const { moveAfterEdit } = useGridNavigation({
    size: { rowCount: viewRows.length, columnCount },
    selection,
    selectionRange,
    getPageRows: () => {
      const visible =
        (tableContainerRef.current?.clientHeight ?? 0) - (theadRef.current?.offsetHeight ?? 0);
      return Math.max(1, Math.floor(visible / rowHeight));
    },
    isEmptyCell: ({ row, col }) => {
      const dataRow = viewToDataIndex(row);
      return dataRow === undefined || !data[dataRow]?.[`col${col}`];
    },
    isSearchOpen: searchOpen,
    select,
    extendTo,
    moveActive,
    selectAll,
    collapseToActive,
  });
  useEffect(() => {
    moveAfterEditRef.current = moveAfterEdit;
  }, [moveAfterEdit]);

  // 一括編集ダイアログ。閉じたら表のセルにフォーカスを戻す
  const [isBulkEditOpen, setIsBulkEditOpen] = useState(false);
  const openBulkEdit = useCallback(() => setIsBulkEditOpen(true), []);
  const closeBulkEdit = useCallback(() => {
    setIsBulkEditOpen(false);
    if (activeCell !== null) {
      revealCell(activeCell);
      focusCell(activeCell);
    }
  }, [activeCell, revealCell, focusCell]);
  const applyBulkEdit = useCallback(
    (value: string) => {
      handleBulkEdit(value);
      closeBulkEdit();
    },
    [handleBulkEdit, closeBulkEdit]
  );

  const isColumnInSelection = (col: number) =>
    selectionRange !== null && col >= selectionRange.startCol && col <= selectionRange.endCol;
  const selectColumn = (col: number, extend: boolean) =>
    selectColumns(col, viewRows.length, extend);

  return (
    <div className={tableStyles.root}>
      <div
        ref={headerWrapperRef}
        className={tableStyles.headerWrapper}
        role="toolbar"
        aria-label="表の操作"
      >
        <Header
          isIgnoreHeaderRow={isIgnoreHeaderRow}
          onUpdateIgnoreHeaderRow={setIsIgnoreHeaderRow}
          rowSize={rowSize}
          isEnabledUndo={isEnabledUndo}
          isEnabledRedo={isEnabledRedo}
          onUndo={undo}
          onRedo={redo}
          onSearch={() => openSearch()}
          onUpdateRowSize={setRowSizeFromHeader}
          onClickApply={handleApply}
          showFilters={showFilters}
          onToggleFilters={handleToggleFilters}
          onClearFilters={handleClearFilters}
          hasActiveFilters={columnFilters.length > 0}
          selectedColumnKey={selectedColumnIndex !== null ? `col${selectedColumnIndex}` : null}
          currentAlignment={getCurrentAlignment()}
          onAlignmentChange={handleAlignmentChange}
          onInsertRow={addRows}
          onDeleteRow={deleteSelectedRows}
          // セルだけの選択でも、ショートカット（Ctrl+Shift+D）と同じく選択範囲の行・列を削除できる
          isRowSelected={selectionRange !== null && !(isColumnSelection && !isRowSelection)}
          onInsertColumn={addColumns}
          onDeleteColumn={deleteSelectedColumns}
          isColumnSelected={selectionRange !== null && !(isRowSelection && !isColumnSelection)}
          onBulkEdit={openBulkEdit}
          onClearSelection={clearSelection}
          onCopy={handleCopyWrapper}
          onPaste={handlePasteWrapper}
          selectedCellsCount={selectedCount}
        />
        <VscodeDivider className={tableStyles.divider} />
      </div>
      <div className={tableStyles.tableWrapper}>
        <DndProvider backend={HTML5Backend}>
          <div
            ref={tableContainerRef}
            // フォーカスしたセルが固定した行番号列の下に隠れないようにする
            style={{ scrollPaddingLeft: `${indexColumnWidth}px` }}
            className={[
              tableStyles.dataGrid,
              tableStyles.tableContainer,
              `${theme === "light" ? "rdg-light" : "rdg-dark"}`,
            ].join(" ")}
          >
            {/* ウィンドウ幅に合わせて列が伸び縮みしないよう、表の幅を列の幅の合計にする */}
            <table className={tableStyles.table} style={{ width: `${table.getTotalSize()}px` }}>
              <thead ref={theadRef} className={tableStyles.thead}>
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id} className={tableStyles.headerRow}>
                    {headerGroup.headers.map((header, headerIndex) => (
                      <HeaderCell
                        key={header.id}
                        header={header}
                        headerIndex={headerIndex}
                        rowIdxKey={ROW_IDX_KEY}
                        isSelected={isColumnSelection && isColumnInSelection(headerIndex - 1)}
                        isInSelection={isColumnInSelection(headerIndex - 1)}
                        focusedColumnIndex={focusedColumnIndex}
                        editingHeaderIndex={editingHeaderIndex}
                        editingHeaderValue={editingHeaderValue}
                        startEditing={startEditing}
                        finishEditing={finishEditing}
                        cancelEditing={cancelEditing}
                        changeEditingValue={changeEditingValue}
                        selectColumn={selectColumn}
                        setFocusedColumnIndex={setFocusedColumnIndex}
                        openColumnContextMenu={handleColumnContextMenu}
                        handleColumnReorder={handleColumnReorder}
                        onColumnResizeStart={startColumnResize}
                        onColumnResize={handleColumnResize}
                        onColumnResizeEnd={endColumnResize}
                        onColumnAutoFit={autoFitColumn}
                      />
                    ))}
                  </tr>
                ))}
                {showFilters &&
                  table.getHeaderGroups().map((headerGroup) => (
                    <tr key={`${headerGroup.id}-filter`} className={tableStyles.filterRow}>
                      {headerGroup.headers.map((header) => (
                        <th
                          key={header.id}
                          className={tableStyles.filterCell}
                          style={{
                            width: `${header.getSize()}px`,
                            minWidth: `${header.getSize()}px`,
                            maxWidth: `${header.getSize()}px`,
                          }}
                        >
                          {header.column.getCanFilter() && header.column.id !== ROW_IDX_KEY ? (
                            <FilterInput
                              column={header.column}
                              ariaLabel={`列「${filterColumnName(header.column.id)}」のフィルター`}
                            />
                          ) : null}
                        </th>
                      ))}
                    </tr>
                  ))}
              </thead>
              <tbody
                className={tableStyles.tbody}
                style={{
                  height: `${rowVirtualizer.getTotalSize()}px`,
                }}
              >
                {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                  const row = table.getRowModel().rows[virtualRow.index];
                  if (!row) return null;
                  const isRowHighlighted =
                    selectionRange !== null &&
                    virtualRow.index >= selectionRange.startRow &&
                    virtualRow.index <= selectionRange.endRow;
                  const rowHeightValue = getRowHeight(row.index);
                  return (
                    <tr
                      key={row.id}
                      data-view-row-index={virtualRow.index}
                      className={tableStyles.dataRow}
                      style={{
                        height: `${rowHeightValue}px`,
                        minHeight: `${rowHeightValue}px`,
                        maxHeight: `${rowHeightValue}px`,
                        transform: `translateY(${virtualRow.start}px)`,
                      }}
                    >
                      {row.getVisibleCells().map((cell, cellIndex) => {
                        const colIndex = cellIndex - 1; // 行番号列を除く
                        const alignment = colIndex >= 0 ? getColumnAlignment(colIndex) : undefined;
                        const isRowIndexCell = cell.column.id === ROW_IDX_KEY;

                        // 行番号でもデータのセルでも、右クリックで行のメニューを開く（大容量モードと同じ）
                        const handleCellContextMenu = (e: React.MouseEvent) => {
                          if (isRowIndexCell) {
                            e.preventDefault();
                            handleRowContextMenu(row.index, e.clientY, e.clientX);
                            return;
                          }
                          // 編集中の入力欄では、標準のメニュー（コピー・貼り付けなど）を残す
                          if (e.target instanceof HTMLTextAreaElement) {
                            return;
                          }
                          e.preventDefault();
                          handleDataCellContextMenu(
                            row.index,
                            virtualRow.index,
                            colIndex,
                            e.clientY,
                            e.clientX
                          );
                        };

                        return (
                          <td
                            key={cell.id}
                            role="gridcell"
                            data-col-index={colIndex}
                            aria-selected={
                              colIndex >= 0 ? isCellSelected(virtualRow.index, colIndex) : undefined
                            }
                            data-selected={isRowIndexCell ? isRowHighlighted : undefined}
                            className={tableStyles.dataCell}
                            onContextMenu={handleCellContextMenu}
                            style={{
                              width: `${cell.column.getSize()}px`,
                              minWidth: `${cell.column.getSize()}px`,
                              maxWidth: `${cell.column.getSize()}px`,
                              textAlign: alignment?.horizontal || "left",
                              verticalAlign: alignment?.vertical || "center",
                              backgroundColor:
                                isRowSelection && isRowHighlighted
                                  ? "var(--vscode-list-activeSelectionBackground)"
                                  : "transparent",
                            }}
                          >
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {renderNotice()}
          </div>
          <PortalManager
            isShowSearch={searchOpen}
            searchProps={{
              incremental: true,
              statusText: searchStatusMessage,
              options: searchMatchOptions,
              onOptionsChange: setSearchMatchOptions,
              replace: {
                onReplace: handleReplace,
                onReplaceAll: handleReplaceAll,
                defaultOpen: replaceRequested,
              },
              isMatching: matchedItemPositions.length > 0,
              machedCount: matchedItemPositions.length,
              searchedSelectedItemIdx: searchedSelectedItemIdx,
              onSearch: handleSearch,
              onNext: handleNextSearch,
              onPrevious: handlePreviousSearch,
              onClose: handleCloseSearch,
            }}
            isRowContextMenuOpen={isRowContextMenuOpen}
            rowContextMenuProps={{
              isContextMenuOpen: isRowContextMenuOpen,
              // 右クリックした行は選択範囲に含まれるため、対象は選択している行数
              count: selectionRange ? selectionRange.endRow - selectionRange.startRow + 1 : 1,
              // セルから開いたメニューには、選択している列への操作も出す
              columnCount: isCellContextMenu
                ? selectionRange
                  ? selectionRange.endCol - selectionRange.startCol + 1
                  : 1
                : undefined,
              menuRef: rowContextMenuRef,
              contextMenuProps: rowContextMenuProps,
              className: "",
              onSelect: selectRowMenuItem,
              onClose: handleCloseRowContextMenu,
            }}
            isHeaderContextMenuOpen={isColumnContextMenuOpen}
            headerContextMenuProps={{
              isContextMenuOpen: isColumnContextMenuOpen,
              count: selectionRange ? selectionRange.endCol - selectionRange.startCol + 1 : 1,
              menuRef: columnContextMenuRef,
              contextMenuProps: columnContextMenuProps,
              className: "",
              onSelect: selectColumnMenuItem,
              onClose: handleCloseColumnContextMenu,
            }}
          />
        </DndProvider>
      </div>
      {columnCount > 0 && (
        <StatusBar
          rows={searchTargetRows}
          totalRowCount={data.length}
          columnCount={columnCount}
          isFiltering={columnFilters.length > 0}
          selection={selectionRange}
          message={statusMessage}
        />
      )}
      {isBulkEditOpen && (
        <TextInputDialog
          title={`選択中の${selectedCount}セルを一括編集`}
          label="設定する値"
          onApply={applyBulkEdit}
          onCancel={closeBulkEdit}
        />
      )}
    </div>
  );
};
