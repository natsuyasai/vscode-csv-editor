import {
  flexRender,
  useTable,
  ColumnDef,
  SortingState,
  ColumnFiltersState,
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
import { useColumnResize } from "@/hooks/useColumnResize";
import { useContextMenus } from "@/hooks/useContextMenus";
import { useGridNavigation, type AfterEditMove } from "@/hooks/useGridNavigation";
import { useHeaderAction } from "@/hooks/useHeaderAction";
import { useHeaderEditing } from "@/hooks/useHeaderEditing";
import { KeyboardShortcut, useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { useRowResize } from "@/hooks/useRowResize";
import { useTableSearch } from "@/hooks/useTableSearch";
import { useUpdateCsvArray } from "@/hooks/useUpdateCsvArray";
import { ROW_ID_KEY, ROW_IDX_KEY, RowSizeType } from "@/types";
import type { CellPosition } from "@/utilities/gridSelection";
import { PortalManager } from "../common/PortalManager";
import { TextInputDialog } from "../common/TextInputDialog";
import { Header } from "../header/Header";
import { EditableCell } from "../table-cell/EditableCell";
import { RowIndexCell } from "../table-cell/RowIndexCell";
import { FilterInput } from "../table-header/FilterInput";
import { HeaderCell } from "../table-header/HeaderCell";
import tableStyles from "./EditableTable.module.scss";
import { buildRowData } from "./rowData";
import {
  createRowIndexMapper,
  identityRowIndexMapper,
  type RowIndexMapper,
} from "./rowIndexMapper";
import { editableTableFeatures, type EditableTableFeatures } from "./tableFeatures";
import type { EditableTableProps, RowData } from "./types";
import { v8CompatAutoSortFn } from "./v8CompatSort";

// データの正本は csvArray で、編集は常に updateCells 等のコールバック経由で行うため、
// useCellSelection の setData フォールバック（履歴管理なし）は使われない
const noopSetData: Dispatch<SetStateAction<RowData[]>> = () => {};

/** 行番号列の幅 */
const ROW_INDEX_COLUMN_WIDTH = 40;

export const EditableTable: FC<EditableTableProps> = ({
  csvArray,
  theme,
  setCSVArray,
  onApply,
}) => {
  const { isIgnoreHeaderRow, rowSize, setIsIgnoreHeaderRow, setRowSize } = useHeaderAction();
  const {
    insertRow: _insertRowRaw,
    deleteRow: _deleteRowRaw,
    updateRow: _updateRow,
    insertCol: _insertColRaw,
    deleteCol: _deleteColRaw,
    updateCol: _updateCol,
    updateCell: _updateCell,
    updateCells: _updateCells,
    moveColumns: _moveColumnsRaw,
    moveRows: _moveRowsRaw,
    undo,
    redo,
    isEnabledUndo,
    isEnabledRedo,
  } = useUpdateCsvArray(csvArray, setCSVArray, isIgnoreHeaderRow);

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

  // セル選択機能
  const {
    followView,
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
    collapseToActive,
    activateCell,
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
  } = useCellSelection(data, noopSetData, _updateCells, viewToDataIndex);

  const activeCell = selection?.active ?? null;
  // セル編集後の移動は表の行数が必要なため後で設定し、セルへは ref 経由で渡す
  const moveAfterEditRef = useRef<((from: CellPosition, move: AfterEditMove) => void) | null>(null);

  // オートフィル機能
  const { isFilling, handleFillStart, handleFillMove, handleFillEnd, isInFillRange } = useAutoFill(
    data,
    _updateCells,
    viewToDataIndex
  );

  const [showFilters, setShowFilters] = useState(false);
  // 行番号・列見出しで選んだ行・列全体の選択
  const isRowSelection = selection?.coversAllColumns === true;
  const isColumnSelection = selection?.coversAllRows === true;
  const selectedColumnIndex = isColumnSelection ? (selectionRange?.startCol ?? null) : null;
  const [focusedColumnIndex, setFocusedColumnIndex] = useState<number | null>(null);

  // 列の配置調整機能
  const {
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

  const _insertRow = useCallback(
    (index: number) => {
      _insertRowRaw(index);
      onRowInserted(Math.min(Math.max(index, 0), dataRowCount));
    },
    [_insertRowRaw, onRowInserted, dataRowCount]
  );

  const _deleteRow = useCallback(
    (index: number) => {
      _deleteRowRaw(index);
      if (index >= 0 && index < dataRowCount) {
        onRowDeleted(index);
      }
    },
    [_deleteRowRaw, onRowDeleted, dataRowCount]
  );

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

  const _insertCol = useCallback(
    (index: number) => {
      _insertColRaw(index);
      const position = Math.min(Math.max(index, 0), columnCount);
      onColumnInserted(position);
      onAlignmentColumnInserted(position);
    },
    [_insertColRaw, onColumnInserted, onAlignmentColumnInserted, columnCount]
  );

  const _deleteCol = useCallback(
    (index: number) => {
      _deleteColRaw(index);
      if (index >= 0 && index < columnCount) {
        onColumnDeleted(index);
        onAlignmentColumnDeleted(index);
      }
    },
    [_deleteColRaw, onColumnDeleted, onAlignmentColumnDeleted, columnCount]
  );

  const _moveColumns = useCallback(
    (from: number, to: number) => {
      _moveColumnsRaw(from, to);
      const isValid = from !== to && from >= 0 && to >= 0 && from < columnCount && to < columnCount;
      if (isValid) {
        onColumnMoved(from, to);
        onAlignmentColumnMoved(from, to);
      }
    },
    [_moveColumnsRaw, onColumnMoved, onAlignmentColumnMoved, columnCount]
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
    {
      deleteRow: _deleteRow,
      insertRow: _insertRow,
    },
    {
      deleteCol: _deleteCol,
      insertCol: _insertCol,
    }
  );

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
  const columns = useMemo((): ColumnDef<EditableTableFeatures, RowData>[] => {
    if (headerRow === undefined || headerRow.length === 0) {
      return [];
    }

    const cols: ColumnDef<EditableTableFeatures, RowData>[] = [
      {
        id: ROW_IDX_KEY,
        accessorKey: ROW_IDX_KEY,
        header: "",
        size: ROW_INDEX_COLUMN_WIDTH,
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
            openRowContextMenu(rowIdx, e.clientY, e.clientX);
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
        // v8 の既定(sortingFn: "auto")と同じ並びにする（v9 は自動判定の標本が変わったため）
        sortFn: v8CompatAutoSortFn,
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
    openRowContextMenu,
    selectRows,
    startResize,
    handleResize,
    endResize,
    getColumnWidth,
  ]);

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
    onColumnFiltersChange: setColumnFilters,
    meta: {
      updateData: (rowIndex: number, columnId: string, value: string) => {
        // columnIdから列インデックスを取得（例: "col0" -> 0）
        const colIndex = parseInt(columnId.replace("col", ""));
        _updateCell(rowIndex, colIndex, value);
      },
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
      handleCellMouseEnter,
      handleCellMouseUp,
      handleShiftClick,
      applyValueToSelectedCells: handleBulkEdit,
      // オートフィル関連
      isFilling,
      isInFillRange,
      handleFillStart,
      handleFillMove,
      handleFillEnd,
      // 行の高さ取得
      getRowHeight,
      // 行の表示位置取得
      getViewRowIndex: (dataRowIndex: number) =>
        rowIndexMapperRef.current.toViewIndex(dataRowIndex) ?? dataRowIndex,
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

  // 検索対象は表示中（ソート・フィルター後）の行
  const searchTargetRows = useMemo(() => viewRows.map((row) => row.original), [viewRows]);

  // 検索機能
  const {
    searchOpen,
    matchedItemPositions,
    searchedSelectedItemIdx,
    handleSearch,
    handleNextSearch,
    handlePreviousSearch,
    handleCloseSearch,
    clearMatches,
    openSearch,
  } = useTableSearch(searchTargetRows, scrollToViewRow, (row, col) => {
    // 検索結果のセルを選択状態にする
    handleCellMouseDown(row, col);
    handleCellMouseUp();
  });

  // ソート・フィルターで表示順が変わると、表示位置で持つ検索結果は別の行を指すため破棄する
  useEffect(() => {
    clearMatches();
  }, [sorting, columnFilters, clearMatches]);

  // rowHeightまたは個別の行の高さが変更されたときにvirtualizerを再計算
  useEffect(() => {
    rowVirtualizer.measure();
  }, [rowHeight, rowHeights, rowVirtualizer]);

  function setRowSizeFromHeader(size: RowSizeType) {
    // rowSizeを設定すると、useEffectでrowHeightが自動的に更新される
    setRowSize(size);
  }

  const handleApply = useCallback(() => {
    onApply();
  }, [onApply]);

  const handleToggleFilters = useCallback(() => {
    setShowFilters(!showFilters);
  }, [showFilters]);

  const handleClearFilters = useCallback(() => {
    setColumnFilters([]);
  }, []);

  /** 行番号で選択した先頭の行のデータ位置 */
  const getSelectedRowIndex = useCallback(
    (): number | null =>
      isRowSelection && selectionRange !== null
        ? (rowIndexMapperRef.current.toDataIndex(selectionRange.startRow) ?? null)
        : null,
    [isRowSelection, selectionRange]
  );

  const handleInsertRow = useCallback(() => {
    _insertRow(getSelectedRowIndex() ?? data.length);
    clearSelection();
  }, [getSelectedRowIndex, data.length, _insertRow, clearSelection]);

  const handleDeleteRow = useCallback(() => {
    const index = getSelectedRowIndex();
    if (index !== null) {
      _deleteRow(index);
      clearSelection();
    }
  }, [getSelectedRowIndex, _deleteRow, clearSelection]);

  const handleInsertColumn = useCallback(() => {
    _insertCol(selectedColumnIndex ?? columnCount);
    clearSelection();
  }, [selectedColumnIndex, columnCount, _insertCol, clearSelection]);

  const handleDeleteColumn = useCallback(() => {
    if (selectedColumnIndex !== null) {
      _deleteCol(selectedColumnIndex);
      clearSelection();
    }
  }, [selectedColumnIndex, _deleteCol, clearSelection]);

  const handleCopyWrapper = useCallback(() => {
    void handleCopy();
  }, [handleCopy]);

  const handlePasteWrapper = useCallback(() => {
    void handlePaste();
  }, [handlePaste]);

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

  // キーボードショートカット（Ctrl/Cmd+Z、Ctrl/Cmd+Shift+Z、Ctrl/Cmd+Y、Ctrl/Cmd+F、Ctrl/Cmd+C/X/V、Delete、Escape）
  // 入力欄(セル編集・検索・フィルター・ヘッダー編集)では標準のテキスト操作を優先する。
  // 検索(Ctrl/Cmd+F)は入力中でも動作させ、Escapeは検索欄から閉じられるようにする。
  const handleToggleSearch = useCallback(() => {
    if (searchOpen) {
      handleCloseSearch();
    } else {
      openSearch();
    }
  }, [searchOpen, openSearch, handleCloseSearch]);

  // Ctrl/Cmd+Shift+D/I/B/L/R の操作対象。
  // 行: 行番号で選択した行 > フォーカス中セルの行(表示位置→データ位置に変換)
  // 列: 列ヘッダーで選択した列 > フォーカス中セルの列
  const resolveTargetRowIndex = useCallback((): number | null => {
    const selected = getSelectedRowIndex();
    if (selected !== null) {
      return selected;
    }
    if (activeCell !== null) {
      return rowIndexMapperRef.current.toDataIndex(activeCell.row) ?? null;
    }
    return null;
  }, [getSelectedRowIndex, activeCell]);

  const resolveTargetColumnIndex = useCallback(
    (): number | null => selectedColumnIndex ?? activeCell?.col ?? null,
    [selectedColumnIndex, activeCell]
  );

  const resetTargetSelection = useCallback(() => {
    setFocusedColumnIndex(null);
    clearSelection();
  }, [clearSelection]);

  const handleShortcutDelete = useCallback(() => {
    // 列見出しで列を選択している場合は列、それ以外は選択している行を削除する
    if (isColumnSelection && !isRowSelection && selectedColumnIndex !== null) {
      _deleteCol(selectedColumnIndex);
      resetTargetSelection();
      return;
    }
    const rowIndex = resolveTargetRowIndex();
    if (rowIndex !== null) {
      _deleteRow(rowIndex);
      resetTargetSelection();
    }
  }, [
    isColumnSelection,
    isRowSelection,
    selectedColumnIndex,
    _deleteCol,
    _deleteRow,
    resolveTargetRowIndex,
    resetTargetSelection,
  ]);

  const handleShortcutInsertRow = useCallback(
    (offset: 0 | 1) => {
      const rowIndex = resolveTargetRowIndex();
      if (rowIndex !== null) {
        _insertRow(rowIndex + offset);
        resetTargetSelection();
      }
    },
    [resolveTargetRowIndex, _insertRow, resetTargetSelection]
  );

  const handleShortcutInsertColumn = useCallback(
    (offset: 0 | 1) => {
      const colIndex = resolveTargetColumnIndex();
      if (colIndex !== null) {
        _insertCol(colIndex + offset);
        resetTargetSelection();
      }
    },
    [resolveTargetColumnIndex, _insertCol, resetTargetSelection]
  );

  // ダイアログや、選択していない列の見出しにフォーカスがある間は、
  // Delete・切り取りで選択中のセルを消さない
  const canClearSelectedCells = useCallback(() => {
    const active = document.activeElement;
    const header = active?.closest("th");
    if (header) {
      const col = Number(header.dataset.colIndex);
      return (
        isColumnSelection &&
        selectionRange !== null &&
        col >= selectionRange.startCol &&
        col <= selectionRange.endCol
      );
    }
    return !active?.closest('[role="dialog"]');
  }, [isColumnSelection, selectionRange]);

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
      { key: "f", mod: true, preventDefault: true, handler: handleToggleSearch },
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
      {
        key: "i",
        mod: true,
        shift: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        handler: () => handleShortcutInsertRow(0),
      },
      {
        key: "b",
        mod: true,
        shift: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        handler: () => handleShortcutInsertRow(1),
      },
      {
        key: "l",
        mod: true,
        shift: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        handler: () => handleShortcutInsertColumn(0),
      },
      {
        key: "r",
        mod: true,
        shift: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        handler: () => handleShortcutInsertColumn(1),
      },
      {
        key: "Escape",
        preventDefault: true,
        condition: () => searchOpen,
        handler: () => handleCloseSearch(),
      },
      {
        key: "c",
        mod: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        handler: () => {
          handleCopy().catch(() => {});
        },
      },
      {
        key: "x",
        mod: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        condition: canClearSelectedCells,
        handler: () => {
          handleCut().catch(() => {});
        },
      },
      {
        key: "Delete",
        ignoreWhenEditing: true,
        preventDefault: true,
        condition: canClearSelectedCells,
        handler: clearSelectedValues,
      },
      {
        key: "v",
        mod: true,
        ignoreWhenEditing: true,
        preventDefault: true,
        handler: () => {
          handlePaste().catch(() => {});
        },
      },
    ],
    [
      undo,
      redo,
      searchOpen,
      handleToggleSearch,
      handleCloseSearch,
      handleCopy,
      handleCut,
      clearSelectedValues,
      canClearSelectedCells,
      handlePaste,
      handleToggleFilters,
      handleShortcutDelete,
      handleShortcutInsertRow,
      handleShortcutInsertColumn,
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

  // 選択の変化に合わせたスクロールとフォーカス
  const { revealCell, focusCell } = useActiveCellView({
    selection,
    containerRef: tableContainerRef,
    scrollToRow: scrollToViewRow,
    stickyWidth: ROW_INDEX_COLUMN_WIDTH,
    getColumnWidth,
  });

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
          onSearch={openSearch}
          onUpdateRowSize={setRowSizeFromHeader}
          onClickApply={handleApply}
          showFilters={showFilters}
          onToggleFilters={handleToggleFilters}
          onClearFilters={handleClearFilters}
          hasActiveFilters={columnFilters.length > 0}
          selectedColumnKey={selectedColumnIndex !== null ? `col${selectedColumnIndex}` : null}
          currentAlignment={getCurrentAlignment()}
          onAlignmentChange={handleAlignmentChange}
          onInsertRow={handleInsertRow}
          onDeleteRow={handleDeleteRow}
          isRowSelected={isRowSelection}
          onInsertColumn={handleInsertColumn}
          onDeleteColumn={handleDeleteColumn}
          isColumnSelected={isColumnSelection}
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
            className={[
              tableStyles.dataGrid,
              tableStyles.tableContainer,
              `${theme === "light" ? "rdg-light" : "rdg-dark"}`,
            ].join(" ")}
          >
            <table className={tableStyles.table}>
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
                        updateCol={_updateCol}
                        startEditing={startEditing}
                        finishEditing={finishEditing}
                        cancelEditing={cancelEditing}
                        changeEditingValue={changeEditingValue}
                        selectColumn={selectColumn}
                        setFocusedColumnIndex={setFocusedColumnIndex}
                        openColumnContextMenu={openColumnContextMenu}
                        handleColumnReorder={handleColumnReorder}
                        onColumnResizeStart={startColumnResize}
                        onColumnResize={handleColumnResize}
                        onColumnResizeEnd={endColumnResize}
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
                            <FilterInput column={header.column} />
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

                        const handleCellContextMenu = isRowIndexCell
                          ? (e: React.MouseEvent) => {
                              e.preventDefault();
                              openRowContextMenu(row.index, e.clientY, e.clientX);
                            }
                          : undefined;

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
          </div>
          <PortalManager
            isShowSearch={searchOpen}
            searchProps={{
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
              menuRef: rowContextMenuRef,
              contextMenuProps: rowContextMenuProps,
              className: "",
              onSelect: handleSelectRowContextMenu,
              onClose: handleCloseRowContextMenu,
            }}
            isHeaderContextMenuOpen={isColumnContextMenuOpen}
            headerContextMenuProps={{
              isContextMenuOpen: isColumnContextMenuOpen,
              menuRef: columnContextMenuRef,
              contextMenuProps: columnContextMenuProps,
              className: "",
              onSelect: handleSelectColumnContextMenu,
              onClose: handleCloseColumnContextMenu,
            }}
          />
        </DndProvider>
      </div>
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
