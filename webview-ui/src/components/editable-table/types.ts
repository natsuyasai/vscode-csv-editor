import type { CellContext, RowData as TanStackRowData, TableFeatures } from "@tanstack/react-table";
import type { ClipMark } from "@/hooks/useCellSelection";
import type { AfterEditMove } from "@/hooks/useGridNavigation";
import type { EditableTableFeatures } from "./tableFeatures";

/**
 * EditableTableのProps型
 */
export interface EditableTableProps {
  csvArray: Array<Array<string>>;
  theme: "light" | "dark";
  setCSVArray: (csv: Array<Array<string>>) => void;
  onApply: () => void;
  /** 拡張機能から内容をまだ受け取っていない（空ファイルの案内を出さない） */
  isLoading?: boolean;
}

/**
 * 行データの型
 */
export type RowData = Record<string, string>;

/**
 * TableMetaの型拡張（v9 では第1型引数に TFeatures が加わった）
 */
declare module "@tanstack/react-table" {
  // 型引数は元の宣言と一致させる必要があるため、未使用でも残す
  /* eslint-disable @typescript-eslint/no-unused-vars */
  interface TableMeta<
    in out TFeatures extends TableFeatures,
    in out TData extends TanStackRowData,
  > {
    /* eslint-enable @typescript-eslint/no-unused-vars */
    updateData?: (rowIndex: number, columnId: string, value: string) => void;
    /** 行(データ位置)の右クリックメニューを開く */
    openRowContextMenu?: (rowIndex: number, top: number, left: number) => void;
    /** 表示位置の行が選択範囲に含まれるか */
    isRowInSelection?: (row: number) => boolean;
    /** 表示位置のセルが選択範囲に含まれるか */
    isCellSelected?: (row: number, col: number) => boolean;
    selectedCount?: number;
    /** アクティブセル（表示位置） */
    focusedCell?: { row: number; col: number } | null;
    /** セルがDOMのフォーカスを受け取ったことを伝える */
    activateCell?: (row: number, col: number) => void;
    /** セル(表示位置)の編集を確定した後に移動する */
    moveAfterEdit?: (row: number, col: number, move: AfterEditMove) => void;
    clearSelection?: () => void;
    handleCellMouseDown?: (row: number, col: number) => void;
    handleCellMouseEnter?: (row: number, col: number) => void;
    handleCellMouseUp?: () => void;
    handleShiftClick?: (row: number, col: number) => void;
    applyValueToSelectedCells?: (value: string) => void;
    // オートフィル関連
    isFilling?: boolean;
    isInFillRange?: (row: number, col: number) => boolean;
    handleFillStart?: (row: number, col: number) => void;
    handleFillMove?: (row: number, col: number) => void;
    handleFillEnd?: () => void;
    /** フィルハンドルを出すセル（選択範囲の右下） */
    fillHandleCell?: { row: number; col: number } | null;
    /** フィルハンドルのダブルクリック（隣の列の値が続く行まで下へ埋める） */
    handleFillDoubleClick?: (row: number, col: number) => void;
    /** コピー・切り取りをした範囲（行は表示位置） */
    clipMark?: ClipMark | null;
    // 行の高さ取得
    getRowHeight?: (rowIndex: number) => number;
    // データ位置(row.index)から表示位置(ソート・フィルター後の並び)を取得
    getViewRowIndex?: (dataRowIndex: number) => number;
    // 表示位置のセルが検索に一致しているか（現在の一致・その他の一致）
    getSearchHighlight?: (row: number, col: number) => "current" | "match" | undefined;
  }
}

/**
 * FilterInputコンポーネントのProps型
 */
export interface FilterInputProps {
  column: {
    getFilterValue: () => unknown;
    setFilterValue: (value: string) => void;
  };
  /** 入力欄のアクセシブルネーム（省略時はプレースホルダー） */
  ariaLabel?: string;
}

/**
 * DraggableHeaderCellコンポーネントのProps型
 */
export interface DraggableHeaderCellProps {
  columnIndex: number;
  children: React.ReactNode;
  onColumnReorder: (sourceIndex: number, targetIndex: number) => void;
  onSort?: (event: unknown) => void;
  onDoubleClick?: () => void;
  onColumnSelect?: (columnIndex: number, extend: boolean) => void;
  onFocusChange?: (isFocused: boolean) => void;
  isSelected: boolean;
}

/**
 * RowIndexCellコンポーネントのProps型
 */
export interface RowIndexCellProps extends CellContext<EditableTableFeatures, RowData, unknown> {
  isSelected: boolean;
  /** shiftKey が true なら、選択を始めた行からこの行まで広げる */
  onSelect: (e?: { shiftKey: boolean }) => void;
  /** true の間は行のドラッグ&ドロップによる並び替えを無効にする（ソート・フィルター適用中） */
  isDragDisabled?: boolean;
  onRowReorder?: (sourceIndex: number, targetIndex: number) => void;
  onContextMenu?: (e: React.MouseEvent, rowIndex: number) => void;
  rowIndex: number;
  onRowResizeStart?: (rowIndex: number) => void;
  onRowResize?: (rowIndex: number, deltaY: number) => void;
  onRowResizeEnd?: () => void;
}

/**
 * コンテキストメニューの位置情報
 */
export interface ContextMenuPosition {
  itemIdx: number;
  top: number;
  left: number;
}
