import {
  flexRender,
  useTable,
  ColumnDef,
  SortingState,
  ColumnFiltersState,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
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
import { useAutoFill } from "@/hooks/useAutoFill";
import { useCellSelection } from "@/hooks/useCellSelection";
import { useColumnAlignment } from "@/hooks/useColumnAlignment";
import { useColumnResize } from "@/hooks/useColumnResize";
import { useContextMenus } from "@/hooks/useContextMenus";
import { useHeaderAction } from "@/hooks/useHeaderAction";
import { useHeaderEditing } from "@/hooks/useHeaderEditing";
import { KeyboardShortcut, useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { useRowResize } from "@/hooks/useRowResize";
import { useTableSearch } from "@/hooks/useTableSearch";
import { useUpdateCsvArray } from "@/hooks/useUpdateCsvArray";
import { ROW_ID_KEY, ROW_IDX_KEY, RowSizeType } from "@/types";
import { toSelectionRange } from "@/utilities/cellRange";
import { isOutsideTableNavigation } from "@/utilities/keyboardTarget";
import { rowIndexWidth } from "@/utilities/rowIndexWidth";
import { toSelectionRect } from "@/utilities/selectionStats";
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
import { useSelectRange } from "./useSelectRange";

// データの正本は csvArray で、編集は常に updateCells 等のコールバック経由で行うため、
// useCellSelection の setData フォールバック（履歴管理なし）は使われない
const noopSetData: Dispatch<SetStateAction<RowData[]>> = () => {};

export const EditableTable: FC<EditableTableProps> = ({
  csvArray,
  theme,
  setCSVArray,
  onApply,
  isLoading = false,
}) => {
  const { isIgnoreHeaderRow, rowSize, setIsIgnoreHeaderRow, setRowSize } = useHeaderAction();
  const {
    createTable,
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
    selectedCells,
    handleCellMouseDown: _handleCellMouseDown,
    handleCellMouseEnter,
    handleCellMouseUp,
    handleShiftClick: _handleShiftClick,
    handleBulkEdit,
    handleCopy,
    handleCut,
    clearSelectedValues,
    handlePaste,
    clearSelection,
    pruneSelection,
  } = useCellSelection(data, noopSetData, _updateCells, viewToDataIndex);

  // セルクリック時にfocusedCellも更新
  const handleCellMouseDown = useCallback(
    (row: number, col: number) => {
      setFocusedCell({ row, col });
      _handleCellMouseDown(row, col);
    },
    [_handleCellMouseDown]
  );

  // Shift+クリック時にもfocusedCellを更新
  const handleShiftClick = useCallback(
    (row: number, col: number) => {
      setFocusedCell({ row, col });
      _handleShiftClick(row, col);
    },
    [_handleShiftClick]
  );

  const [showFilters, setShowFilters] = useState(false);
  const [selectedRowIndex, setSelectedRowIndex] = useState<number | null>(null);
  const [selectedColumnIndex, setSelectedColumnIndex] = useState<number | null>(null);
  const [focusedColumnIndex, setFocusedColumnIndex] = useState<number | null>(null);
  const [focusedCell, setFocusedCell] = useState<{ row: number; col: number } | null>(null);

  // オートフィル機能。選択範囲全体を元にし、フィル後は広げた範囲を選択する
  const selectionRange = useMemo(
    () => toSelectionRange(selectedCells, focusedCell),
    [selectedCells, focusedCell]
  );
  const selectRange = useSelectRange(_handleCellMouseDown, handleCellMouseUp, _handleShiftClick);
  const { isFilling, handleFillStart, handleFillMove, handleFillEnd, isInFillRange } = useAutoFill(
    data,
    _updateCells,
    viewToDataIndex,
    selectionRange,
    selectRange
  );

  // 列の配置調整機能
  const {
    handleAlignmentChange,
    getCurrentAlignment,
    getColumnAlignment,
    onColumnInserted: onAlignmentColumnInserted,
    onColumnDeleted: onAlignmentColumnDeleted,
    onColumnMoved: onAlignmentColumnMoved,
  } = useColumnAlignment(selectedColumnIndex);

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
          const isSelected = props.table.options.meta?.selectedRowIndex === rowIndex;
          const onSelect = () => {
            // セル選択を解除
            clearSelection();

            const currentSelected = props.table.options.meta?.selectedRowIndex;
            if (currentSelected === rowIndex) {
              props.table.options.meta?.setSelectedRowIndex?.(null);
            } else {
              props.table.options.meta?.setSelectedRowIndex?.(rowIndex);
            }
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
        sortFn: cellSortFn,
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
    clearSelection,
    startResize,
    handleResize,
    endResize,
    getColumnWidth,
    indexColumnWidth,
  ]);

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
    onColumnFiltersChange: setColumnFilters,
    meta: {
      updateData: (rowIndex: number, columnId: string, value: string) => {
        // columnIdから列インデックスを取得（例: "col0" -> 0）
        const colIndex = parseInt(columnId.replace("col", ""));
        _updateCell(rowIndex, colIndex, value);
      },
      selectedRowIndex,
      setSelectedRowIndex,
      selectedCells,
      focusedCell,
      setFocusedCell,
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
      fillHandleCell: selectionRange && {
        row: selectionRange.endRow,
        col: selectionRange.endCol,
      },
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

  // 仮想スクロールのための参照
  const tableContainerRef = useRef<HTMLDivElement>(null);
  // ヘッダーツールバー領域の参照（列選択解除の対象外にするため）
  const headerWrapperRef = useRef<HTMLDivElement>(null);

  // 行の仮想化
  // 行の高さは行の実体(データ位置)に紐づくため、表示位置からデータ位置へ変換して取得する
  const rowVirtualizer = useVirtualizer({
    count: viewRows.length,
    getScrollElement: () => tableContainerRef.current,
    estimateSize: (index) => getRowHeight(viewRows[index]?.index ?? index),
    overscan: 10,
  });

  // 表示位置の行へスクロール（個別の行高さは仮想スクローラが反映する）
  const scrollToViewRow = useCallback(
    (viewRowIdx: number) => {
      rowVirtualizer.scrollToIndex(viewRowIdx, { align: "auto" });
    },
    [rowVirtualizer]
  );

  // 検索の一致セルが横方向にも見える位置へスクロールする（左に固定した行番号列の裏に隠さない）
  const scrollToSearchMatch = (viewRowIdx: number, colIdx: number) => {
    scrollToViewRow(viewRowIdx);
    const container = tableContainerRef.current;
    if (container === null) {
      return;
    }
    let left = 0;
    for (let col = 0; col < colIdx; col++) {
      left += getColumnWidth(col);
    }
    const right = left + getColumnWidth(colIdx);
    const visibleWidth = container.clientWidth - indexColumnWidth;
    if (left < container.scrollLeft) {
      container.scrollLeft = left;
    } else if (right > container.scrollLeft + visibleWidth) {
      // 列が表示領域より広いときは左端を優先する
      container.scrollLeft = Math.min(left, right - visibleWidth);
    }
  };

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
  } = useTableSearch(searchTargetRows, scrollToSearchMatch, {
    startPosition: focusedCell,
    columnCount,
    onClose: (match) => {
      // 現在の一致を選択する。移動しない場合は元のセルへフォーカスを戻す
      if (match) {
        handleCellMouseDown(match.rowIdx, match.colIdx);
        handleCellMouseUp();
      } else {
        setFocusedCell((cell) => cell && { ...cell });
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

  // ソート・フィルターで表示順が変わると、表示位置で持つ選択・フォーカスは
  // 別の行を指してしまうため破棄する
  useEffect(() => {
    clearSelection();
    setFocusedCell(null);
  }, [sorting, columnFilters, clearSelection]);

  // 元に戻す等で表が小さくなったら、範囲外になった選択を外す
  useEffect(() => {
    pruneSelection(viewRows.length, columnCount);
  }, [viewRows.length, columnCount, pruneSelection]);

  // rowHeightまたは個別の行の高さが変更されたときにvirtualizerを再計算
  useEffect(() => {
    rowVirtualizer.measure();
  }, [rowHeight, rowHeights, rowVirtualizer]);

  function setRowSizeFromHeader(size: RowSizeType) {
    // rowSizeを設定すると、useEffectでrowHeightが自動的に更新される
    setRowSize(size);
  }

  // ステータス表示の集計対象
  const selectionRect = useMemo(() => toSelectionRect(selectedCells), [selectedCells]);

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
    setColumnFilters([]);
  }, []);

  const handleInsertRow = useCallback(() => {
    const index = selectedRowIndex !== null ? selectedRowIndex : data.length;
    _insertRow(index);
    setSelectedRowIndex(null);
  }, [selectedRowIndex, data.length, _insertRow]);

  const handleDeleteRow = useCallback(() => {
    if (selectedRowIndex !== null) {
      _deleteRow(selectedRowIndex);
      setSelectedRowIndex(null);
    }
  }, [selectedRowIndex, _deleteRow]);

  const handleInsertColumn = useCallback(() => {
    const index = selectedColumnIndex !== null ? selectedColumnIndex : (csvArray[0]?.length ?? 0);
    _insertCol(index);
    setSelectedColumnIndex(null);
  }, [selectedColumnIndex, csvArray, _insertCol]);

  const handleDeleteColumn = useCallback(() => {
    if (selectedColumnIndex !== null) {
      _deleteCol(selectedColumnIndex);
      setSelectedColumnIndex(null);
    }
  }, [selectedColumnIndex, _deleteCol]);

  const handleCopyWrapper = useCallback(() => {
    void handleCopy();
  }, [handleCopy]);

  const handlePasteWrapper = useCallback(() => {
    void handlePaste();
  }, [handlePaste]);

  // コンテキストメニュー外クリック時にメニューを閉じる、HeaderCell以外クリック時に列選択を解除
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

      // HeaderCell以外をクリックした場合、列選択を解除
      if (selectedColumnIndex !== null) {
        // HeaderCell（th要素）またはその子要素をクリックしたかチェック
        const isHeaderCellClick = target.closest("th") !== null;
        // ヘッダーツールバー（列操作ボタンを含む）をクリックした場合は解除しない
        const isHeaderWrapperClick = headerWrapperRef.current?.contains(target) ?? false;
        if (!isHeaderCellClick && !isHeaderWrapperClick) {
          setSelectedColumnIndex(null);
          setFocusedColumnIndex(null);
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
    selectedColumnIndex,
    rowContextMenuRef,
    columnContextMenuRef,
    handleCloseRowContextMenu,
    handleCloseColumnContextMenu,
  ]);

  // キーボードショートカット（Ctrl/Cmd+Z、Ctrl/Cmd+Shift+Z、Ctrl/Cmd+Y、Ctrl/Cmd+F、Ctrl/Cmd+H、Ctrl/Cmd+C/X/V、Delete）
  // 入力欄(セル編集・検索・フィルター・ヘッダー編集)では標準のテキスト操作を優先する。
  // 検索(Ctrl/Cmd+F)と置換(Ctrl/Cmd+H)は入力中でも動作させる。開いた後の操作は Search が処理する。
  // Ctrl/Cmd+Shift+D/I/B/L/R の操作対象。
  // 行: 行番号で選択した行 > フォーカス中セルの行(表示位置→データ位置に変換)
  // 列: 列ヘッダーで選択した列 > フォーカス中セルの列
  const resolveTargetRowIndex = useCallback((): number | null => {
    if (selectedRowIndex !== null) {
      return selectedRowIndex;
    }
    if (focusedCell !== null) {
      return rowIndexMapperRef.current.toDataIndex(focusedCell.row) ?? null;
    }
    return null;
  }, [selectedRowIndex, focusedCell]);

  const resolveTargetColumnIndex = useCallback((): number | null => {
    if (selectedColumnIndex !== null) {
      return selectedColumnIndex;
    }
    return focusedCell?.col ?? null;
  }, [selectedColumnIndex, focusedCell]);

  const resetTargetSelection = useCallback(() => {
    setSelectedRowIndex(null);
    setSelectedColumnIndex(null);
    setFocusedColumnIndex(null);
    setFocusedCell(null);
    clearSelection();
  }, [clearSelection]);

  const handleShortcutDelete = useCallback(() => {
    // 行番号で行を選択している場合は行、列ヘッダーで列を選択している場合は列、
    // どちらも無ければフォーカス中セルの行を削除する
    if (selectedRowIndex === null && selectedColumnIndex !== null) {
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
    selectedRowIndex,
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

  // 列見出し・ダイアログ・検索欄にフォーカスがある間は、Delete・切り取りで選択中のセルを消さない
  const canClearSelectedCells = useCallback(
    () => !document.activeElement?.closest('th, [role="dialog"], [role="search"]'),
    []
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
      openSearch,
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

  // 表示中のセルのフォーカス対象を探す（仮想スクロールで描画していない行は null）
  const findCellButton = useCallback(
    (cell: { row: number; col: number }) =>
      tableContainerRef.current?.querySelector<HTMLElement>(
        `tr[data-view-row-index="${cell.row}"] td[data-col-index="${cell.col}"] div[role="button"]`
      ),
    []
  );

  // 一括編集ダイアログ。閉じたら表のセルにフォーカスを戻す
  const [isBulkEditOpen, setIsBulkEditOpen] = useState(false);
  const openBulkEdit = useCallback(() => setIsBulkEditOpen(true), []);
  const closeBulkEdit = useCallback(() => {
    setIsBulkEditOpen(false);
    if (focusedCell !== null) {
      scrollToViewRow(focusedCell.row);
      findCellButton(focusedCell)?.focus();
    }
  }, [focusedCell, scrollToViewRow, findCellButton]);
  const applyBulkEdit = useCallback(
    (value: string) => {
      handleBulkEdit(value);
      closeBulkEdit();
    },
    [handleBulkEdit, closeBulkEdit]
  );

  // focusedCellが変更されたときに該当セルにフォーカスを当てる
  // focusedCell.row は表示位置。DOM上の並び(仮想スクロールで描画中の行のみ)ではなく
  // data-view-row-index 属性で対象を探し、未描画の行は仮想スクローラで描画対象にする
  useEffect(() => {
    if (focusedCell === null) {
      return;
    }

    scrollToViewRow(focusedCell.row);

    // 未描画の行は、描画された時点で EditableCell が自身でフォーカスを取得する
    findCellButton(focusedCell)?.focus();
  }, [focusedCell, scrollToViewRow, findCellButton]);

  // 矢印キーでセル選択を移動
  useEffect(() => {
    const handleArrowKeyNavigation = (e: KeyboardEvent) => {
      // 編集中（ヘッダー編集またはセル編集中）の場合は移動しない
      if (editingHeaderIndex !== null) {
        return;
      }

      // 入力欄・選択系・ダイアログ・検索欄・ツールバーのキー操作では動作しない
      if (isOutsideTableNavigation(e)) {
        return;
      }

      if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        return;
      }

      e.preventDefault();

      // 移動範囲は表示されている行(ソート・フィルター後)
      const totalRows = viewRows.length;
      const totalCols = csvArray[0]?.length || 0;

      if (totalRows === 0 || totalCols === 0) {
        return;
      }

      let newRow = focusedCell?.row ?? 0;
      let newCol = focusedCell?.col ?? 0;

      switch (e.key) {
        case "ArrowUp":
          newRow = Math.max(0, newRow - 1);
          break;
        case "ArrowDown":
          newRow = Math.min(totalRows - 1, newRow + 1);
          break;
        case "ArrowLeft":
          newCol = Math.max(0, newCol - 1);
          break;
        case "ArrowRight":
          newCol = Math.min(totalCols - 1, newCol + 1);
          break;
      }

      setFocusedCell({ row: newRow, col: newCol });

      // Shiftキーが押されている場合は範囲選択
      if (e.shiftKey) {
        handleShiftClick(newRow, newCol);
      } else {
        // 通常の移動時は単一セル選択
        handleCellMouseDown(newRow, newCol);
        handleCellMouseUp();
      }
    };

    document.addEventListener("keydown", handleArrowKeyNavigation);
    return () => {
      document.removeEventListener("keydown", handleArrowKeyNavigation);
    };
  }, [
    editingHeaderIndex,
    focusedCell,
    viewRows.length,
    csvArray,
    handleCellMouseDown,
    handleCellMouseUp,
    handleShiftClick,
  ]);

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
          onInsertRow={handleInsertRow}
          onDeleteRow={handleDeleteRow}
          isRowSelected={selectedRowIndex !== null}
          onInsertColumn={handleInsertColumn}
          onDeleteColumn={handleDeleteColumn}
          isColumnSelected={selectedColumnIndex !== null}
          onBulkEdit={openBulkEdit}
          onClearSelection={clearSelection}
          onCopy={handleCopyWrapper}
          onPaste={handlePasteWrapper}
          selectedCellsCount={selectedCells.size}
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
              <thead className={tableStyles.thead}>
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id} className={tableStyles.headerRow}>
                    {headerGroup.headers.map((header, headerIndex) => (
                      <HeaderCell
                        key={header.id}
                        header={header}
                        headerIndex={headerIndex}
                        rowIdxKey={ROW_IDX_KEY}
                        selectedColumnIndex={selectedColumnIndex}
                        focusedColumnIndex={focusedColumnIndex}
                        editingHeaderIndex={editingHeaderIndex}
                        editingHeaderValue={editingHeaderValue}
                        updateCol={_updateCol}
                        startEditing={startEditing}
                        finishEditing={finishEditing}
                        cancelEditing={cancelEditing}
                        changeEditingValue={changeEditingValue}
                        setSelectedColumnIndex={setSelectedColumnIndex}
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
                  const isRowSelected = selectedRowIndex === row.index;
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
                            className={tableStyles.dataCell}
                            onContextMenu={handleCellContextMenu}
                            style={{
                              width: `${cell.column.getSize()}px`,
                              minWidth: `${cell.column.getSize()}px`,
                              maxWidth: `${cell.column.getSize()}px`,
                              textAlign: alignment?.horizontal || "left",
                              verticalAlign: alignment?.vertical || "center",
                              backgroundColor: isRowSelected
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
      {columnCount > 0 && (
        <StatusBar
          rows={searchTargetRows}
          totalRowCount={data.length}
          columnCount={columnCount}
          isFiltering={columnFilters.length > 0}
          selection={selectionRect}
        />
      )}
      {isBulkEditOpen && (
        <TextInputDialog
          title={`選択中の${selectedCells.size}セルを一括編集`}
          label="設定する値"
          onApply={applyBulkEdit}
          onCancel={closeBulkEdit}
        />
      )}
    </div>
  );
};
