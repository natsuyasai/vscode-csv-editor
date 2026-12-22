import { CellContext } from "@tanstack/react-table";
import { FC, useCallback, useEffect, useRef, useState } from "react";
import { TABLE_EDITOR_ATTRIBUTE } from "../../utilities/activeEdit";
import { isImeComposing, isImeInputStart } from "../../utilities/ime";
import { isFocusInSearch } from "../../utilities/keyboardTarget";
import type { EditableTableFeatures } from "../editable-table/tableFeatures";
import { RowData } from "../editable-table/types";
import styles from "./EditableCell.module.scss";

/**
 * 編集可能なセルコンポーネント
 *
 * セルの表示と編集を管理します。
 * - ダブルクリックで編集モード
 * - キーボードショートカット（Enter、Space、Delete、Backspace、文字入力）
 * - セル選択のサポート
 */
export const EditableCell: FC<CellContext<EditableTableFeatures, RowData, unknown>> = (props) => {
  const cellValue = props.getValue();
  let initialValue = "";
  if (typeof cellValue === "string") {
    initialValue = cellValue;
  } else if (typeof cellValue === "number" || typeof cellValue === "boolean") {
    initialValue = String(cellValue);
  }
  const [isEditing, setIsEditing] = useState(false);
  const [value, setValue] = useState(initialValue);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const cellRef = useRef<HTMLDivElement>(null);
  const clickTimeoutRef = useRef<number | null>(null);
  const clickCountRef = useRef(0);

  // セル選択状態の取得
  // 選択・フォーカス・範囲計算は表示位置(ソート・フィルター後の並び)で扱う
  const rowIndex = props.table.options.meta?.getViewRowIndex?.(props.row.index) ?? props.row.index;
  const columnId = props.column.id;
  const columnIndex = columnId.startsWith("col") ? parseInt(columnId.substring(3)) : -1;
  const cellKey = `${rowIndex}-${columnIndex}`;
  const isInSelectedCells = props.table.options.meta?.selectedCells?.has(cellKey) ?? false;

  // focusedCellを安全に取得
  const meta = props.table.options.meta;
  const focusedCellValue = meta?.focusedCell;
  const isFocused =
    focusedCellValue !== null &&
    focusedCellValue !== undefined &&
    focusedCellValue.row === rowIndex &&
    focusedCellValue.col === columnIndex;

  const isSelected = isInSelectedCells || isFocused;

  const fillHandleCell = meta?.fillHandleCell;
  const showsFillHandle = fillHandleCell?.row === rowIndex && fillHandleCell.col === columnIndex;

  useEffect(() => {
    setValue(initialValue);
  }, [initialValue]);

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus();
      const textLen = textareaRef.current.value.length;
      textareaRef.current.setSelectionRange(textLen, textLen);
    }
  }, [isEditing]);

  // focusedCellが変更されたときにフォーカスを当てる
  useEffect(() => {
    // 仮想スクロールで描画し直されたときに、検索欄からフォーカスを奪わない
    if (isFocused && !isEditing && cellRef.current && !isFocusInSearch()) {
      cellRef.current.focus();
    }
  }, [isFocused, isEditing]);

  const handleClick = () => {
    clickCountRef.current += 1;

    if (clickCountRef.current === 2) {
      // ダブルクリック
      setIsEditing(true);
      clickCountRef.current = 0;
      if (clickTimeoutRef.current) {
        window.clearTimeout(clickTimeoutRef.current);
        clickTimeoutRef.current = null;
      }
    } else {
      // シングルクリック - タイムアウト後にリセット
      if (clickTimeoutRef.current) {
        window.clearTimeout(clickTimeoutRef.current);
      }
      clickTimeoutRef.current = window.setTimeout(() => {
        clickCountRef.current = 0;
        clickTimeoutRef.current = null;
      }, 300);
    }
  };

  const handleBlur = () => {
    setIsEditing(false);
    props.table.options.meta?.updateData?.(props.row.index, props.column.id, value);
  };

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      // IME変換中のキー(変換確定のEnterなど)は編集の確定・キャンセルに使わない
      if (isImeComposing(e)) {
        return;
      }
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        setIsEditing(false);

        // Ctrl+Enter: 選択中のすべてのセルに同じ値を適用
        if (e.ctrlKey || e.metaKey) {
          const selectedCells = props.table.options.meta?.selectedCells;
          if (selectedCells && selectedCells.size > 1) {
            // 複数セルが選択されている場合は一括適用
            props.table.options.meta?.applyValueToSelectedCells?.(value);
          } else {
            // 単一セルの場合は通常の更新
            props.table.options.meta?.updateData?.(props.row.index, props.column.id, value);
          }
        } else {
          // 通常のEnter: 現在のセルのみ更新
          props.table.options.meta?.updateData?.(props.row.index, props.column.id, value);

          // 編集モードを抜けた後、下のセルにフォーカスを移動
          const totalRows = props.table.getRowModel().rows.length;
          const nextRowIndex = rowIndex + 1;

          if (nextRowIndex < totalRows && columnIndex >= 0) {
            // 選択状態をクリア
            props.table.options.meta?.clearSelection?.();

            // 下のセルが存在する場合選択を移動
            props.table.options.meta?.setFocusedCell?.({
              row: nextRowIndex,
              col: columnIndex,
            });
          }
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        setValue(initialValue);
        setIsEditing(false);
      }
    },
    [props.table, props.row.index, props.column.id, value, initialValue, rowIndex, columnIndex]
  );

  const handleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (columnIndex >= 0) {
        // 行選択を解除
        props.table.options.meta?.setSelectedRowIndex?.(null);

        // Shiftキーが押されている場合は範囲選択
        if (e.shiftKey) {
          props.table.options.meta?.handleShiftClick?.(rowIndex, columnIndex);
        } else {
          props.table.options.meta?.handleCellMouseDown?.(rowIndex, columnIndex);
        }
      }
    },
    [columnIndex, rowIndex, props.table.options.meta]
  );

  const handleMouseEnter = useCallback(() => {
    if (columnIndex >= 0) {
      props.table.options.meta?.handleCellMouseEnter?.(rowIndex, columnIndex);

      // オートフィル中の場合は、フィル範囲を更新
      if (props.table.options.meta?.isFilling) {
        props.table.options.meta?.handleFillMove?.(rowIndex, columnIndex);
      }
    }
  }, [columnIndex, rowIndex, props.table.options.meta]);

  const handleMouseUp = useCallback(() => {
    props.table.options.meta?.handleCellMouseUp?.();
  }, [props.table.options.meta]);

  const handleFocus = useCallback(() => {
    // フォーカスを受け取った時にfocusedCellを更新
    // 注: clearSelectionは呼ばない（矢印キーでの範囲選択を維持するため）
    if (columnIndex >= 0) {
      // 新しいフォーカスセルを設定
      const setFocusedCellFn = props.table.options.meta?.setFocusedCell;
      setFocusedCellFn?.({ row: rowIndex, col: columnIndex });
    }
  }, [columnIndex, rowIndex, props.table.options.meta]);

  const handleCellKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === "Tab") {
        // Tabキー: 選択をクリア（ブラウザのデフォルト動作でフォーカス移動）
        const clearSelectionFn = props.table.options.meta?.clearSelection;
        clearSelectionFn?.();
        // デフォルト動作を許可（次のセルへフォーカス移動）
        return;
      } else if (isImeInputStart(e)) {
        // IME入力開始: preventDefaultせず、空の編集状態に移行してIMEの変換をtextareaへ引き継ぐ
        setValue("");
        setIsEditing(true);
      } else if (e.key === "Enter" || e.key === " ") {
        // 既定動作を止めないと、フォーカスが移った入力欄に改行や空白が入る
        e.preventDefault();
        setIsEditing(true);
      } else if (e.key === "Delete") {
        // Deleteキー: 内容をクリアするが、編集モードには移行しない
        e.preventDefault();
        // 選択がある場合は、表のショートカットが選択中の全セルをまとめてクリアする
        if ((props.table.options.meta?.selectedCells?.size ?? 0) > 0) return;
        setValue("");
        props.table.options.meta?.updateData?.(props.row.index, props.column.id, "");
      } else if (e.key === "Backspace") {
        // Backspaceキー: 内容をクリアして編集モードに移行
        e.preventDefault();
        setValue("");
        setIsEditing(true);
      } else if (!e.ctrlKey && !e.altKey && !e.metaKey && !e.repeat && e.key.length === 1) {
        // 通常の文字入力: 内容をクリアして入力した文字から編集モードに移行
        e.preventDefault();
        setValue(e.key);
        setIsEditing(true);
      } else if (e.key === "F2") {
        e.preventDefault();
        setIsEditing(true);
      }
    },
    [props.table.options.meta, props.row.index, props.column.id]
  );

  const handleFillHandleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (columnIndex >= 0) {
        const handleFillStartFn = props.table.options.meta?.handleFillStart;
        handleFillStartFn?.(rowIndex, columnIndex);
      }
    },
    [columnIndex, rowIndex, props.table.options.meta]
  );

  if (isEditing) {
    return (
      <textarea
        ref={textareaRef}
        className={styles.textArea}
        {...{ [TABLE_EDITOR_ATTRIBUTE]: true }}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        rows={1}
      />
    );
  }

  const isInFillRangeFn = props.table.options.meta?.isInFillRange;
  const isFillRange = isInFillRangeFn ? isInFillRangeFn(rowIndex, columnIndex) : false;

  // 行の高さを取得
  const getRowHeightFn = props.table.options.meta?.getRowHeight;
  // 行の高さは行の実体に紐づくため、表示位置ではなくデータ位置で取得する
  const rowHeight = getRowHeightFn ? getRowHeightFn(props.row.index) : undefined;

  const searchHighlight = props.table.options.meta?.getSearchHighlight?.(rowIndex, columnIndex);
  const searchClassName = {
    none: "",
    match: styles.cellSearchMatch,
    current: styles.cellSearchCurrent,
  }[searchHighlight ?? "none"];

  // セルのクラス名を決定
  const cellClassName = `${styles.cell} ${
    isFillRange ? styles.cellFillRange : isSelected ? styles.cellSelected : styles.cellNormal
  } ${searchClassName}`;

  return (
    <div
      ref={cellRef}
      className={cellClassName}
      data-search-match={searchHighlight}
      onClick={handleClick}
      onMouseDown={handleMouseDown}
      onMouseEnter={handleMouseEnter}
      onMouseUp={handleMouseUp}
      onFocus={handleFocus}
      onKeyDown={handleCellKeyDown}
      role="button"
      tabIndex={columnIndex === -1 ? -1 : 0}
      style={
        rowHeight
          ? {
              height: `${rowHeight}px`,
              minHeight: `${rowHeight}px`,
              maxHeight: `${rowHeight}px`,
            }
          : undefined
      }
    >
      {value}
      {/* フィルハンドル（選択範囲の右下のセルにのみ表示） */}
      {showsFillHandle && (
        <div
          className={styles.fillHandle}
          role="button"
          aria-label="Auto fill handle"
          tabIndex={-1}
          onMouseDown={handleFillHandleMouseDown}
        />
      )}
    </div>
  );
};
