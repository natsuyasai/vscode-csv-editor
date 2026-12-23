import { FC, useState, useCallback } from "react";
import { useDrag, useDrop } from "react-dnd";
import { DraggableHeaderCellProps } from "../editable-table/types";
import styles from "./DraggableHeaderCell.module.scss";

/**
 * ドラッグ可能なヘッダーセルコンポーネント
 * - 列の並び替え（ドラッグ&ドロップ）
 * - 列選択（クリック。Shift+クリックで広げる）
 * - 選択している列の Enter / Space でのソート
 * - フォーカス管理
 */
export const DraggableHeaderCell: FC<DraggableHeaderCellProps> = ({
  columnIndex,
  children,
  onColumnReorder,
  onSort,
  onDoubleClick,
  onColumnSelect,
  onFocusChange,
  isSelected,
}) => {
  const [isFocused, setIsFocused] = useState(false);

  const [{ isDragging }, drag] = useDrag({
    type: "COL_DRAG",
    item: { index: columnIndex },
    collect: (monitor) => ({
      isDragging: monitor.isDragging(),
    }),
  });

  const [{ isOver }, drop] = useDrop({
    accept: "COL_DRAG",
    drop: (item: { index: number }) => {
      onColumnReorder(item.index, columnIndex);
    },
    collect: (monitor) => ({
      isOver: monitor.isOver(),
      canDrop: monitor.canDrop(),
    }),
  });

  const combinedRef = useCallback(
    (node: HTMLDivElement | null) => {
      drag(node);
      drop(node);
    },
    [drag, drop]
  );

  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      onColumnSelect?.(columnIndex, e.shiftKey);
    },
    [onColumnSelect, columnIndex]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if ((e.key !== "Enter" && e.key !== " ") || !isFocused) return;
      e.preventDefault();
      // 選択している列はソートを切り替え、そうでなければ列を選択する
      if (isSelected && onSort) {
        onSort(e);
      } else {
        onColumnSelect?.(columnIndex, false);
      }
    },
    [isFocused, isSelected, onSort, onColumnSelect, columnIndex]
  );

  const handleFocus = useCallback(() => {
    setIsFocused(true);
    if (onFocusChange) {
      onFocusChange(true);
    }
  }, [onFocusChange]);

  const handleBlur = useCallback(() => {
    setIsFocused(false);
    if (onFocusChange) {
      onFocusChange(false);
    }
  }, [onFocusChange]);

  // クラス名を決定
  const cellClassName = `${styles.headerCell} ${
    isOver ? styles.headerCellHover : styles.headerCellNormal
  } ${isFocused ? styles.headerCellFocused : ""} ${isDragging ? styles.headerCellDragging : ""}`;

  return (
    <div
      ref={combinedRef}
      className={cellClassName}
      role="button"
      tabIndex={0}
      onClick={handleClick}
      onDoubleClick={onDoubleClick}
      onKeyDown={handleKeyDown}
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      {children}
    </div>
  );
};
