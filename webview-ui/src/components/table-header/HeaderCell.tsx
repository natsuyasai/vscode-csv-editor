import { flexRender, Header as TanStackHeader } from "@tanstack/react-table";
import { FC, useCallback, useRef, useState } from "react";
import { TABLE_EDITOR_ATTRIBUTE } from "../../utilities/activeEdit";
import { isImeComposing, isImeInputStart } from "../../utilities/ime";
import type { EditableTableFeatures } from "../editable-table/tableFeatures";
import { RowData } from "../editable-table/types";
import { DraggableHeaderCell } from "./DraggableHeaderCell";
import styles from "./HeaderCell.module.scss";

const SORT_INDICATORS = { asc: "🔼", desc: "🔽" } as const;

interface HeaderCellProps {
  header: TanStackHeader<EditableTableFeatures, RowData, unknown>;
  headerIndex: number;
  rowIdxKey: string;
  /** 列全体が選択されているか */
  isSelected: boolean;
  /** 選択範囲にこの列が含まれるか（列見出しを強調する） */
  isInSelection: boolean;
  focusedColumnIndex: number | null;
  editingHeaderIndex: number | null;
  editingHeaderValue: string;
  updateCol: (columnIndex: number, value: string) => void;
  startEditing: (columnIndex: number, value: string) => void;
  finishEditing: () => void;
  cancelEditing: () => void;
  changeEditingValue: (value: string) => void;
  selectColumn: (columnIndex: number, extend: boolean) => void;
  setFocusedColumnIndex: (index: number | null) => void;
  openColumnContextMenu: (columnIndex: number, top: number, left: number) => void;
  handleColumnReorder: (sourceIndex: number, targetIndex: number) => void;
  onColumnResizeStart?: (columnIndex: number) => void;
  onColumnResize?: (columnIndex: number, deltaX: number) => void;
  onColumnResizeEnd?: () => void;
  /** 列の右端のダブルクリックで、内容に合わせた幅にする */
  onColumnAutoFit?: (columnIndex: number) => void;
}

/**
 * ヘッダーセルコンポーネント
 *
 * テーブルのヘッダーセルを表示し、以下の機能を提供します：
 * - 編集モード（ダブルクリック、F2キー、文字入力）
 * - キーボードショートカット（Delete、Backspace）
 * - ソートボタン（昇順→降順→解除）
 * - 列の並び替え
 * - コンテキストメニュー
 * - 列幅のリサイズ（右端のダブルクリックで内容に合わせる）
 */
export const HeaderCell: FC<HeaderCellProps> = ({
  header,
  headerIndex,
  rowIdxKey,
  isSelected,
  isInSelection,
  focusedColumnIndex,
  editingHeaderIndex,
  editingHeaderValue,
  updateCol,
  startEditing,
  finishEditing,
  cancelEditing,
  changeEditingValue,
  selectColumn,
  setFocusedColumnIndex,
  openColumnContextMenu,
  handleColumnReorder,
  onColumnResizeStart,
  onColumnResize,
  onColumnResizeEnd,
  onColumnAutoFit,
}) => {
  const [isResizeHover, setIsResizeHover] = useState(false);
  const resizeStartX = useRef<number>(0);
  const columnIndex = header.column.id === rowIdxKey ? null : headerIndex - 1;
  // ヘッダー行を無視している場合は列名が無いため、列番号で呼ぶ
  const sortLabelName =
    typeof header.column.columnDef.header === "string" && header.column.columnDef.header !== ""
      ? header.column.columnDef.header
      : String(headerIndex);
  const isFocused = columnIndex !== null && focusedColumnIndex === columnIndex;
  const isEditing = columnIndex !== null && editingHeaderIndex === columnIndex;

  // キーボード処理
  const handleHeaderKeyDown = (e: React.KeyboardEvent) => {
    if (columnIndex === null) return;

    // 編集モード中の処理
    if (isEditing) {
      // textareaのonKeyDownで処理されるため、ここでは何もしない
      return;
    }

    // 編集モードでない場合の処理
    // Delete は列名ではなく選択中のセルを消すため、表のショートカットに任せる
    if (e.key === "Backspace") {
      // ヘッダーの値を削除して編集モードに移行
      updateCol(columnIndex, "");
      startEditing(columnIndex, "");
    } else if (isImeInputStart(e)) {
      // IME入力開始: preventDefaultせず空値で編集を開始し、IMEの変換をtextareaへ引き継ぐ
      startEditing(columnIndex, "");
    } else if (e.key === "F2") {
      // 編集モードに移行
      const renderedHeader = flexRender(header.column.columnDef.header, header.getContext());
      let headerValue = "";
      if (typeof renderedHeader === "string") {
        headerValue = renderedHeader;
      } else if (typeof renderedHeader === "number" || typeof renderedHeader === "boolean") {
        headerValue = String(renderedHeader);
      }
      startEditing(columnIndex, headerValue);
    } else if (
      !e.ctrlKey &&
      !e.altKey &&
      !e.metaKey &&
      !e.repeat &&
      e.key.length === 1 &&
      // Space は列の選択に使う
      e.key !== " "
    ) {
      // 通常の文字入力で編集モードに移行
      e.preventDefault();
      startEditing(columnIndex, e.key);
    }
  };

  const handleHeaderContextMenu = (e: React.MouseEvent) => {
    if (columnIndex !== null) {
      e.preventDefault();
      openColumnContextMenu(columnIndex, e.clientY, e.clientX);
    }
  };

  const handleHeaderEditKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // IME変換中のキー(変換確定のEnterなど)は編集の確定・キャンセルに使わない
    if (isImeComposing(e)) {
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      finishEditing();
    } else if (e.key === "Escape") {
      cancelEditing();
    } else if (e.key === "Tab") {
      e.preventDefault();
      finishEditing();
    }
  };

  const handleHeaderEditBlur = () => {
    finishEditing();
  };

  const handleHeaderFocusChange = (focused: boolean) => {
    if (columnIndex !== null) {
      setFocusedColumnIndex(focused ? columnIndex : null);
    }
  };

  const handleHeaderDoubleClick = () => {
    if (columnIndex !== null) {
      const renderedHeader = flexRender(header.column.columnDef.header, header.getContext());
      let headerValue = "";
      if (typeof renderedHeader === "string") {
        headerValue = renderedHeader;
      } else if (typeof renderedHeader === "number" || typeof renderedHeader === "boolean") {
        headerValue = String(renderedHeader);
      }
      startEditing(columnIndex, headerValue);
    }
  };

  // リサイズハンドラーのマウスダウン
  const handleResizeMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (columnIndex === null) return;

      // ドラッグ操作を妨げないよう、イベントの伝播を停止
      e.preventDefault();
      e.stopPropagation();

      resizeStartX.current = e.clientX;
      onColumnResizeStart?.(columnIndex);

      const handleMouseMove = (moveEvent: MouseEvent) => {
        moveEvent.preventDefault();
        // 累積的なdeltaXを計算（開始位置からの差分）
        const deltaX = moveEvent.clientX - resizeStartX.current;
        onColumnResize?.(columnIndex, deltaX);
      };

      const handleMouseUp = () => {
        onColumnResizeEnd?.();
        document.removeEventListener("mousemove", handleMouseMove);
        document.removeEventListener("mouseup", handleMouseUp);
      };

      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
    },
    [columnIndex, onColumnResizeStart, onColumnResize, onColumnResizeEnd]
  );

  // リサイズハンドラーのクリックイベントを停止して、セル選択を妨げないようにする。
  // ダブルクリックは内容に合わせた幅にする
  const handleResizeClick = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.detail === 2 && columnIndex !== null) {
        onColumnAutoFit?.(columnIndex);
      }
    },
    [columnIndex, onColumnAutoFit]
  );

  return (
    <th
      key={header.id}
      tabIndex={-1}
      className={styles.headerCell}
      data-col-index={columnIndex ?? undefined}
      data-selected={isInSelection}
      onKeyDown={handleHeaderKeyDown}
      onContextMenu={handleHeaderContextMenu}
      style={{
        width: `${header.getSize()}px`,
        minWidth: `${header.getSize()}px`,
        maxWidth: `${header.getSize()}px`,
        backgroundColor: isFocused
          ? "var(--vscode-list-hoverBackground)"
          : isSelected
            ? "var(--vscode-list-activeSelectionBackground)"
            : isInSelection
              ? "var(--vscode-list-inactiveSelectionBackground)"
              : "var(--vscode-editor-background)",
        color: isSelected ? "var(--vscode-list-activeSelectionForeground)" : "inherit",
        cursor: header.column.getCanSort() ? "pointer" : "default",
        outline: isFocused ? "2px solid var(--vscode-focusBorder)" : "none",
        position: "relative",
      }}
    >
      {header.isPlaceholder ? null : columnIndex !== null ? (
        isEditing ? (
          <textarea
            ref={(el) => {
              if (el) {
                el.focus();
                el.setSelectionRange(el.value.length, el.value.length);
              }
            }}
            value={editingHeaderValue}
            onChange={(e) => changeEditingValue(e.target.value)}
            onKeyDown={handleHeaderEditKeyDown}
            onBlur={handleHeaderEditBlur}
            className={styles.headerEditTextarea}
            {...{ [TABLE_EDITOR_ATTRIBUTE]: true }}
          />
        ) : (
          <>
            <div className={styles.headerInner}>
              <DraggableHeaderCell
                columnIndex={columnIndex}
                isSelected={isSelected}
                onColumnReorder={handleColumnReorder}
                onColumnSelect={selectColumn}
                onFocusChange={handleHeaderFocusChange}
                onDoubleClick={handleHeaderDoubleClick}
                onSort={
                  header.column.getCanSort() ? header.column.getToggleSortingHandler() : undefined
                }
              >
                <div className={styles.headerContent}>
                  {flexRender(header.column.columnDef.header, header.getContext())}
                </div>
              </DraggableHeaderCell>
              {/* 列の選択やドラッグの操作と混ざらないよう、ドラッグする要素の外に置く */}
              {header.column.getCanSort() && (
                <button
                  type="button"
                  className={styles.sortButton}
                  aria-label={`列「${sortLabelName}」をソート`}
                  onMouseDown={(e) => e.stopPropagation()}
                  // 列名の編集などの、見出しのキー操作にしない
                  onKeyDown={(e) => e.stopPropagation()}
                  onClick={header.column.getToggleSortingHandler()}
                >
                  {SORT_INDICATORS[header.column.getIsSorted() as "asc" | "desc"] ?? "↕"}
                </button>
              )}
            </div>
            <button
              type="button"
              className={`${styles.headerResizeHandle} ${isResizeHover ? styles.headerResizeHandleHover : ""}`}
              onMouseDown={handleResizeMouseDown}
              onClick={handleResizeClick}
              onMouseEnter={() => setIsResizeHover(true)}
              onMouseLeave={() => setIsResizeHover(false)}
              aria-label="列の幅を調整"
            />
          </>
        )
      ) : (
        <div className={styles.headerContent}>
          {flexRender(header.column.columnDef.header, header.getContext())}
        </div>
      )}
    </th>
  );
};
