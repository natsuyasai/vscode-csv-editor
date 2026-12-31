import { CellContext } from "@tanstack/react-table";
import { FC, useCallback, useEffect, useRef, useState } from "react";
import type { AfterEditMove } from "@/hooks/useGridNavigation";
import { isInRange } from "@/utilities/cellRange";
import { TABLE_EDITOR_ATTRIBUTE } from "../../utilities/activeEdit";
import { isImeComposing, isImeInputStart } from "../../utilities/ime";
import type { EditableTableFeatures } from "../editable-table/tableFeatures";
import { RowData } from "../editable-table/types";
import styles from "./EditableCell.module.scss";

/** 文字の入力で始めた編集中の矢印キーと、確定した後の移動 */
const ENTRY_MODE_MOVES: Record<string, AfterEditMove> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

/**
 * 編集可能なセルコンポーネント
 *
 * セルの表示と編集を管理します（キー操作は表計算ソフトに合わせる）。
 * - ダブルクリック・F2 で編集（矢印キーは入力欄の中の移動）
 * - 文字の入力・Backspace で入力（矢印キーで確定して隣のセルへ移る）。F2 で切り替える
 * - Enter / Shift+Enter は編集を始めずに下・上へ移る（表のキー操作 useGridNavigation が扱う）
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
  // 文字の入力で始めた編集（表計算ソフトの「入力」の状態）。矢印キーで確定して隣のセルへ移る。
  // F2・ダブルクリックで始めた編集（「編集」の状態）では、矢印キーは入力欄の中の移動に使う。F2 で切り替える
  const [isEntryMode, setIsEntryMode] = useState(false);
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
  const isInSelectedCells =
    props.table.options.meta?.isCellSelected?.(rowIndex, columnIndex) ?? false;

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

  // アクティブセルになったときと編集を終えたときにフォーカスを当てる。
  // 並び替え・フィルター・仮想スクロールの描画し直しで、表の外の部品(検索欄など)からはフォーカスを奪わない
  useEffect(() => {
    if (!isFocused || isEditing) return;
    const active = document.activeElement;
    if (active === null || active === document.body || active.closest("td") !== null) {
      cellRef.current?.focus({ preventScroll: true });
    }
  }, [isFocused, isEditing]);

  const handleClick = () => {
    clickCountRef.current += 1;

    if (clickCountRef.current === 2) {
      // ダブルクリック
      setIsEntryMode(false);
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
      const meta = props.table.options.meta;
      // 編集を確定して移る
      const commitAndMove = (move: AfterEditMove) => {
        e.preventDefault();
        setIsEditing(false);
        meta?.updateData?.(props.row.index, props.column.id, value);
        meta?.moveAfterEdit?.(rowIndex, columnIndex, move);
      };

      if (e.key === "Enter" && e.altKey) {
        // Alt+Enter: カーソル位置に改行を入れる（Shift+Enterは標準の改行のまま）
        e.preventDefault();
        const textarea = e.currentTarget;
        textarea.setRangeText("\n", textarea.selectionStart, textarea.selectionEnd, "end");
        setValue(textarea.value);
      } else if (e.key === "Enter") {
        if (e.ctrlKey || e.metaKey) {
          // Ctrl+Enter: 選択中のすべてのセルに同じ値を適用。1セルなら確定してその場に留まる
          if ((meta?.selectedCount ?? 0) > 1) {
            e.preventDefault();
            setIsEditing(false);
            meta?.applyValueToSelectedCells?.(value);
          } else {
            commitAndMove("stay");
          }
        } else {
          // Enter で確定して下へ、Shift+Enter で確定して上へ（セル内の改行は Alt+Enter）
          commitAndMove(e.shiftKey ? "up" : "down");
        }
      } else if (e.key === "F2") {
        // 矢印キーの役割を切り替える（確定して移る ⇔ 入力欄の中の移動）
        e.preventDefault();
        setIsEntryMode((entry) => !entry);
      } else if (
        isEntryMode &&
        e.key in ENTRY_MODE_MOVES &&
        !e.shiftKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        commitAndMove(ENTRY_MODE_MOVES[e.key]);
      } else if (e.key === "Tab") {
        commitAndMove(e.shiftKey ? "previous" : "next");
      } else if (e.key === "Escape") {
        e.preventDefault();
        setValue(initialValue);
        setIsEditing(false);
      }
    },
    [
      props.table,
      props.row.index,
      props.column.id,
      value,
      initialValue,
      rowIndex,
      columnIndex,
      isEntryMode,
    ]
  );

  const handleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      // 右クリックは選択中の範囲を崩さない
      if (e.button !== 0 && isInSelectedCells) return;
      if (columnIndex >= 0) {
        // Shiftキーが押されている場合は範囲選択
        if (e.shiftKey) {
          // アクティブセル(始点)からフォーカスを移さない
          e.preventDefault();
          props.table.options.meta?.handleShiftClick?.(rowIndex, columnIndex);
        } else {
          props.table.options.meta?.handleCellMouseDown?.(rowIndex, columnIndex);
        }
      }
    },
    [columnIndex, rowIndex, isInSelectedCells, props.table.options.meta]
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
    if (columnIndex >= 0) {
      props.table.options.meta?.activateCell?.(rowIndex, columnIndex);
    }
  }, [columnIndex, rowIndex, props.table.options.meta]);

  const handleCellKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      // 移動キー(矢印・Tabなど)は表全体で扱う
      if (isImeInputStart(e)) {
        // IME入力開始: preventDefaultせず、空の編集状態に移行してIMEの変換をtextareaへ引き継ぐ
        setValue("");
        setIsEntryMode(true);
        setIsEditing(true);
      } else if (e.key === "Delete") {
        // Deleteキー: 内容をクリアするが、編集モードには移行しない
        e.preventDefault();
        // 選択がある場合は、表のショートカットが選択中の全セルをまとめてクリアする
        if ((props.table.options.meta?.selectedCount ?? 0) > 0) return;
        setValue("");
        props.table.options.meta?.updateData?.(props.row.index, props.column.id, "");
      } else if (e.key === "Backspace") {
        // Backspaceキー: 内容をクリアして編集モードに移行
        e.preventDefault();
        setValue("");
        setIsEntryMode(true);
        setIsEditing(true);
      } else if (!e.ctrlKey && !e.altKey && !e.metaKey && !e.repeat && e.key.length === 1) {
        // 通常の文字入力（空白を含む）: 内容をクリアして入力した文字から編集モードに移行
        e.preventDefault();
        setValue(e.key);
        setIsEntryMode(true);
        setIsEditing(true);
      } else if (e.key === "F2") {
        e.preventDefault();
        setIsEntryMode(false);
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

  // コピー・切り取りをした範囲の外周に点線の枠を出す
  const clipMark = props.table.options.meta?.clipMark;
  const isInClipMark =
    clipMark !== null && clipMark !== undefined && isInRange(clipMark.range, rowIndex, columnIndex);
  const clipMarkClassName = isInClipMark
    ? [
        styles.clipMark,
        rowIndex === clipMark.range.startRow ? styles.clipMarkTop : "",
        rowIndex === clipMark.range.endRow ? styles.clipMarkBottom : "",
        columnIndex === clipMark.range.startCol ? styles.clipMarkLeft : "",
        columnIndex === clipMark.range.endCol ? styles.clipMarkRight : "",
      ].join(" ")
    : "";

  // セルのクラス名を決定
  const cellClassName = `${styles.cell} ${
    isFillRange ? styles.cellFillRange : isSelected ? styles.cellSelected : styles.cellNormal
  } ${searchClassName} ${clipMarkClassName}`;

  return (
    <div
      ref={cellRef}
      className={cellClassName}
      data-search-match={searchHighlight}
      data-clip-mark={isInClipMark ? clipMark.kind : undefined}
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
        // クリックはセルに伝えない（2回のクリックで編集が始まらないようにする）。キーボードでは Ctrl+D で下へ埋められる
        // eslint-disable-next-line jsx-a11y/click-events-have-key-events
        <div
          className={styles.fillHandle}
          role="button"
          aria-label="Auto fill handle"
          tabIndex={-1}
          onMouseDown={handleFillHandleMouseDown}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => {
            // セルのダブルクリック（編集の開始）にはしない
            e.stopPropagation();
            props.table.options.meta?.handleFillDoubleClick?.(rowIndex, columnIndex);
          }}
          title="ドラッグで続きを入力、ダブルクリックで隣の列の最後の行まで入力"
        />
      )}
    </div>
  );
};
