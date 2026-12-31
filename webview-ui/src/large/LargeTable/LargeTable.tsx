import type { ThemeKind } from "@message/messageTypeToWebview";
import {
  elementScroll,
  observeElementRect,
  useVirtualizer,
  type Virtualizer,
} from "@tanstack/react-virtual";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { isClipboardMenuValue } from "../../components/common/BaseContextMenu";
import { FilterInput } from "../../components/table-header/FilterInput";
import { RowContextMenu } from "../../components/table-row/RowContextMenu";
import type { SortState } from "../LargeApp/largeQuery";
import { createHandleAllocator } from "../rowSource/handleAllocator";
import type { RowSource } from "../rowSource/RowSource";
import { useRowSource } from "../rowSource/useRowSource";
import {
  HEADER_ROW,
  revealHorizontalOffset,
  revealOffset,
  type CellPosition,
} from "./cellNavigation";
import { autoColumnWidth, measureTextWidth } from "./columnWidth";
import { LargeCellEditor } from "./LargeCellEditor";
import { clampRange, isInRange, rangeCellCount } from "./largeSelection";
import styles from "./LargeTable.module.scss";
import { computeScrollScale, rowDomTop, toDomOffset, toVirtualOffset } from "./scrollScaling";
import { useDragAutoScroll } from "./useDragAutoScroll";
import { useLargeColumnWidths } from "./useLargeColumnWidths";
import { useLargeRangeActions, type LargeTableClipboard } from "./useLargeRangeActions";
import { useLargeSelection } from "./useLargeSelection";
import { useLargeTableEditing } from "./useLargeTableEditing";

export type { LargeTableClipboard } from "./useLargeRangeActions";

/** 行の高さ（通常モードの既定「normal」と同じ） */
export const LARGE_ROW_HEIGHT = 40;
/** 固定ヘッダーの高さ */
export const LARGE_HEADER_HEIGHT = 40;
/** フィルタ行（ヘッダーの下に固定表示する）の高さ */
export const LARGE_FILTER_ROW_HEIGHT = 36;
/** 列幅の既定（通常モードの既定と同じ） */
export const LARGE_COLUMN_WIDTH = 150;
/** 列名の横のソートボタンの幅（自動調整で列名が隠れないようにする） */
const SORT_BUTTON_WIDTH = 24;
/** 表示範囲の前後に余分に描画する行数 */
const OVERSCAN = 10;

/** 行番号列の幅。桁数に合わせて広げる（最小 40px は通常モードと同じ） */
const rowIndexWidth = (rowCount: number) => Math.max(40, String(rowCount).length * 8 + 16);

/** ソート・フィルタの操作（指定するとヘッダーにソートボタン、必要ならフィルタ行を出す） */
export interface LargeTableQuery {
  /** false ならソートボタンを押せない（インデックス作成中） */
  enabled: boolean;
  /** 表示するソート条件 */
  sort: SortState | null;
  onSortToggle: (column: number) => void;
  filterRowVisible: boolean;
  /** 列ごとのフィルタ入力 */
  filterTexts: readonly string[];
  onFilterChange: (column: number, text: string) => void;
}

/** 検索で一致したセルへ選択とスクロールを移す要求。seq が変わるたびに移動する */
export interface LargeTableJump extends CellPosition {
  seq: number;
}

export interface LargeTableProps {
  source: RowSource;
  theme: ThemeKind;
  /** true なら編集・行の挿入/削除をしない（インデックス作成中）。選択の移動はできる */
  readOnly?: boolean;
  /** 追加行の負のハンドルを採番する（省略時はこの表の中で -1 から順に） */
  allocateHandle?: () => number;
  query?: LargeTableQuery;
  jump?: LargeTableJump | null;
  /** 選択中のセルが変わったとき（検索の開始位置に使う） */
  onSelectionChange?: (cell: CellPosition | null) => void;
  /** コピー・貼り付けに使うクリップボード（省略時は navigator.clipboard） */
  clipboard?: LargeTableClipboard;
  /** 利用者に知らせるメッセージ（コピー・貼り付けの上限を超えたときなど）。null は前のメッセージを消す */
  onNotice?: (message: string | null) => void;
  /** 選択しているデータのセル数が変わったとき（選択が無い・ヘッダーなら 0） */
  onSelectedCellCountChange?: (count: number) => void;
}

/** セルの DOM を探すためのキー（ヘッダーは行 -1） */
const cellKey = (row: number, col: number) => `${String(row)}:${String(col)}`;

type ScrollCallback = () => void;

const sortAttribute = (sort: SortState | null, col: number) =>
  sort?.column === col ? (sort.direction === "asc" ? "ascending" : "descending") : "none";

/** 通常モードのヘッダーと同じ 🔼/🔽。ソートしていない列は並べ替えられることを示す印 */
const sortIndicator = (sort: SortState | null, col: number) =>
  sort?.column === col ? (sort.direction === "asc" ? "🔼" : "🔽") : "↕";

/**
 * 大容量モードの表。
 * - `@tanstack/react-virtual` で表示範囲の行だけを描画し、その範囲を `source.ensureRange` で要求する
 * - 未取得の行は読み込み中（aria-busy）のプレースホルダーで表示する
 * - 行数×行高がブラウザの最大要素高を超える場合は、DOM 上の高さを上限に収め、
 *   スクロール位置を比例で変換する（scrollScaling.ts）。これで末尾行までスクロールバーで移動できる
 * - セルの選択（クリック・移動キー・Tab・Ctrl+A）と矩形の範囲選択（ドラッグ・Shift+クリック・Shift+移動キー。
 *   ドラッグで表の端まで動かすと自動でスクロールする）、
 *   行番号・列ヘッダーのクリックで行・列の全体を選択する（useLargeSelection.ts）。
 *   列幅は列ヘッダーの右端のドラッグ・ダブルクリックで変える（useLargeColumnWidths.ts）。表の幅には合わせない。
 *   行番号列は横スクロールしても左に固定する。
 * - セル・ヘッダーの編集、行の挿入・削除（行番号・セルの右クリックメニュー、Ctrl+Shift+I/B/D）。
 *   編集は source.applyOps に渡す（useLargeTableEditing.ts）。source が applyOps を持たない・readOnly のときは選択だけ
 * - 範囲の Ctrl+C / Ctrl+X / Ctrl+V / Delete（useLargeRangeActions.ts。10万セルまで。readOnly のときはコピーだけ）
 * - 列の挿入・削除、行・列のドラッグ&ドロップ、オートフィルは出さない（大容量モードでは使えない）
 */
export function LargeTable({
  source,
  theme,
  readOnly = false,
  allocateHandle,
  query,
  jump,
  onSelectionChange,
  clipboard,
  onNotice,
  onSelectedCellCountChange,
}: LargeTableProps) {
  useRowSource(source);
  const rowCount = source.rowCount;
  const header = source.header;
  const filterRowVisible = query?.filterRowVisible === true;
  const headerHeight = LARGE_HEADER_HEIGHT + (filterRowVisible ? LARGE_FILTER_ROW_HEIGHT : 0);
  // 仮想スクローラのコールバック（描画外で呼ばれる）から最新のヘッダーの高さと表示領域を参照する
  const headerHeightRef = useRef(headerHeight);
  const rectRef = useRef<{ width: number; height: number } | null>(null);
  const applyRectRef = useRef<((rect: { width: number; height: number }) => void) | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const [viewportHeight, setViewportHeight] = useState(0);
  const scale = useMemo(
    () => computeScrollScale(rowCount, LARGE_ROW_HEIGHT, viewportHeight),
    [rowCount, viewportHeight]
  );
  // 仮想スクローラのコールバック（描画外で呼ばれる）から最新のスケールを参照する
  const scaleRef = useRef(scale);
  const reportOffsetRef = useRef<ScrollCallback | null>(null);

  const virtualizer = useVirtualizer<HTMLDivElement, HTMLTableRowElement>({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => LARGE_ROW_HEIGHT,
    overscan: OVERSCAN,
    // 表示領域の高さから固定ヘッダーの分を除く
    observeElementRect: (instance: Virtualizer<HTMLDivElement, HTMLTableRowElement>, cb) => {
      const apply = (rect: { width: number; height: number }) => {
        const height = Math.max(0, rect.height - headerHeightRef.current);
        setViewportHeight(height);
        cb({ width: rect.width, height });
      };
      applyRectRef.current = apply;
      const stop = observeElementRect(instance, (rect) => {
        rectRef.current = rect;
        apply(rect);
      });
      return () => {
        applyRectRef.current = null;
        stop?.();
      };
    },
    // DOM のスクロール位置を仮想のスクロール位置に変換して渡す。
    // 仮想スクローラが DOM の最大スクロール量と比べて補正しないよう、isScrolling は常に false で渡す
    observeElementOffset: (instance, cb) => {
      const element = instance.scrollElement;
      if (!element) {
        return;
      }
      const report = () => cb(toVirtualOffset(element.scrollTop, scaleRef.current), false);
      reportOffsetRef.current = report;
      report();
      element.addEventListener("scroll", report, { passive: true });
      return () => {
        element.removeEventListener("scroll", report);
        reportOffsetRef.current = null;
      };
    },
    scrollToFn: (offset, options, instance) =>
      elementScroll(toDomOffset(offset, scaleRef.current), options, instance),
  });

  // フィルタ行の表示でヘッダーの高さが変わると、表示領域（ヘッダーを除く高さ）も変わる。
  // スクロール領域自体の大きさは変わらず測り直しが起きないため、最後に測った大きさから計算し直す
  useLayoutEffect(() => {
    headerHeightRef.current = headerHeight;
    if (rectRef.current) {
      applyRectRef.current?.(rectRef.current);
    }
  }, [headerHeight]);

  // 行数・表示領域が変わると変換の比率が変わるため、現在の DOM 位置から仮想位置を取り直す
  useLayoutEffect(() => {
    scaleRef.current = scale;
    reportOffsetRef.current?.();
  }, [scale]);

  const columns = useLargeColumnWidths(header.length, LARGE_COLUMN_WIDTH);
  const indexWidth = rowIndexWidth(rowCount);

  const items = virtualizer.getVirtualItems();
  const firstIndex = items.length > 0 ? items[0].index : 0;
  const lastIndex = items.length > 0 ? items[items.length - 1].index : -1;

  useEffect(() => {
    if (lastIndex >= firstIndex) {
      source.ensureRange(firstIndex, lastIndex + 1);
    }
  }, [source, firstIndex, lastIndex]);

  const editable = !readOnly && source.applyOps !== undefined;
  const [fallbackAllocator] = useState(() => createHandleAllocator());
  const nextHandle = () => (allocateHandle ? allocateHandle() : fallbackAllocator.next());
  const cursor = useLargeSelection({ rowCount, colCount: header.length });
  const { focusedCell, selection, select, selectRange, pressCell, enterCell } = cursor;
  const { kind, pressRowHeader, pressColumnHeader } = cursor;
  const ranges = useLargeRangeActions({
    source,
    editable,
    selection,
    selectRange,
    select,
    allocateHandle: nextHandle,
    clipboard,
    onNotice,
  });
  const {
    editing,
    takeFocusRequest,
    startEditing,
    changeEditingValue,
    finishEditing,
    cancelEditing,
    handleGridKeyDown,
    openRowMenu,
    rowMenu,
  } = useLargeTableEditing({
    source,
    cursor,
    editable,
    allocateHandle: nextHandle,
    pageRows: Math.max(1, Math.floor(viewportHeight / LARGE_ROW_HEIGHT)),
    clearSelection: ranges.clear,
    deleteRows: ranges.deleteRows,
    onNotice,
  });
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!ranges.handleClipboardKey(e, editing !== null)) {
      handleGridKeyDown(e);
    }
  };

  // 列の右端の内容に合わせる（描画している行と列名の幅を測る）
  const fitColumn = (col: number) => {
    const container = scrollRef.current;
    if (!container) {
      return;
    }
    const texts = items.map((item) => source.getRow(item.index)?.[col] ?? "");
    columns.setWidth(
      col,
      autoColumnWidth({
        contentWidth: measureTextWidth(container, texts),
        headerWidth: measureTextWidth(container, [header[col] ?? ""], true),
        headerExtra: query ? SORT_BUTTON_WIDTH : 0,
      })
    );
  };

  // 選択したセルが表示領域の外なら、その行・列が見える位置までスクロールする。
  // 行のスクロール位置は仮想座標で計算し、DOM の位置へ変換して設定する（ジャンプと同じ方法）
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!focusedCell || !element) {
      return;
    }
    if (cursor.revealColumnRef.current) {
      // 左に固定した行番号列の分を除いた、右側の表示領域に収める（列の位置も行番号列の右端からの距離にする）
      const start = columns.columnStart(focusedCell.col, 0);
      const left = revealHorizontalOffset(
        start,
        start + columns.widthOf(focusedCell.col),
        element.scrollLeft,
        element.clientWidth - indexWidth
      );
      if (left !== null) {
        element.scrollLeft = left;
      }
    }
    const target = revealOffset(
      focusedCell.row,
      LARGE_ROW_HEIGHT,
      toVirtualOffset(element.scrollTop, scaleRef.current),
      viewportHeight
    );
    if (target !== null) {
      element.scrollTop = toDomOffset(target, scaleRef.current);
      reportOffsetRef.current?.();
    }
    // 選択が変わったときだけ動かす（スクロール中に選択位置へ引き戻さない）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusedCell]);

  const adjustDraggedCell = useDragAutoScroll({
    scrollRef,
    headerHeight,
    indexWidth,
    cursor,
    bounds: { rowCount, colCount: header.length },
  });

  // 選択の変化を知らせる（検索は選択中のセルの行から始める）
  const onSelectionChangeRef = useRef(onSelectionChange);
  onSelectionChangeRef.current = onSelectionChange;
  useEffect(() => {
    onSelectionChangeRef.current?.(focusedCell);
  }, [focusedCell]);

  const selectedRange = clampRange(selection, { rowCount, colCount: header.length });
  const selectedCellCount = selectedRange ? rangeCellCount(selectedRange) : 0;
  const onSelectedCellCountChangeRef = useRef(onSelectedCellCountChange);
  onSelectedCellCountChangeRef.current = onSelectedCellCountChange;
  useEffect(() => {
    onSelectedCellCountChangeRef.current?.(selectedCellCount);
  }, [selectedCellCount]);

  // 検索で一致したセルを選択し、その行が表示領域の先頭になる位置へスクロールする。
  // フォーカスは検索欄に残す（select の第2引数 false）。ジャンプは DOM の位置へ変換して設定する
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!jump || !element || source.rowCount === 0) {
      return;
    }
    const row = Math.min(jump.row, source.rowCount - 1);
    select({ row, col: jump.col }, false);
    element.scrollTop = toDomOffset(row * LARGE_ROW_HEIGHT, scaleRef.current);
    reportOffsetRef.current?.();
    // 要求（seq）が変わったときだけ動かす
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump?.seq]);

  // 選択したセルへフォーカスを移す。行がまだ描画されていなければ、描画された後の描画で移す
  useEffect(() => {
    if (!focusedCell) {
      return;
    }
    const element = scrollRef.current?.querySelector<HTMLElement>(
      `[data-cell="${cellKey(focusedCell.row, focusedCell.col)}"]`
    );
    if (element && takeFocusRequest()) {
      // スクロールは上の効果で行うため、フォーカスの移動ではスクロールしない
      element.focus({ preventScroll: true });
    }
  });

  const isFocused = (row: number, col: number) =>
    focusedCell !== null && focusedCell.row === row && focusedCell.col === col;
  const editorFor = (row: number, col: number, multiline: boolean) =>
    editing !== null && editing.row === row && editing.col === col ? (
      <LargeCellEditor
        value={editing.value}
        label={multiline ? "セルの編集" : "列名の編集"}
        multiline={multiline}
        entryMode={editing.entry === true}
        onChange={changeEditingValue}
        onCommit={finishEditing}
        onCancel={cancelEditing}
        onBlur={() => finishEditing("blur")}
      />
    ) : null;
  const isSelected = (row: number, col: number) =>
    isFocused(row, col) || isInRange(selection, row, col);
  /** 行・列の全体を選択しているか（見出しの aria-selected） */
  const isWholeRow = (row: number) =>
    (kind === "rows" || kind === "all") &&
    selection !== null &&
    row >= selection.startRow &&
    row < selection.endRow;
  const isWholeColumn = (col: number) =>
    (kind === "columns" || kind === "all") &&
    selection !== null &&
    col >= selection.startCol &&
    col < selection.endCol;
  /** 選択中のセルがある行・列か（見出しを強調表示する） */
  const isActiveRow = (row: number) =>
    selection !== null && row >= selection.startRow && row < selection.endRow;
  const isActiveColumn = (col: number) =>
    selection === null
      ? focusedCell?.col === col
      : col >= selection.startCol && col < selection.endCol;
  const cellClass = (row: number, col: number, base: string) =>
    [
      base,
      isFocused(row, col) ? styles.selected : isInRange(selection, row, col) ? styles.inRange : "",
      editing?.row === row && editing.col === col ? styles.editing : "",
    ]
      .filter(Boolean)
      .join(" ");

  const virtualOffset = virtualizer.scrollOffset ?? 0;
  const domOffset = toDomOffset(virtualOffset, scale);
  const tableWidth = indexWidth + columns.totalWidth;
  const fixedWidth = (width: number) => ({
    width: `${String(width)}px`,
    minWidth: `${String(width)}px`,
    maxWidth: `${String(width)}px`,
  });
  const indexStyle = fixedWidth(indexWidth);

  return (
    <div
      ref={scrollRef}
      role="region"
      aria-label="大容量CSVの表"
      className={[styles.scroller, theme === "light" ? "rdg-light" : "rdg-dark"].join(" ")}
    >
      <table
        // セルを選択・編集する表なので grid にする（table への role="grid" は ARIA の想定どおりの使い方）
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role
        role="grid"
        aria-rowcount={rowCount + 1}
        aria-colcount={header.length + 1}
        aria-readonly={!editable}
        tabIndex={-1}
        className={styles.table}
        style={{ width: `${String(tableWidth)}px` }}
        onKeyDown={handleKeyDown}
      >
        <thead className={styles.thead} style={{ height: `${String(headerHeight)}px` }}>
          <tr className={styles.row} style={{ height: `${String(LARGE_HEADER_HEIGHT)}px` }}>
            <th scope="col" className={styles.indexHeader} style={indexStyle}>
              <span className={styles.visuallyHidden}>行番号</span>
            </th>
            {header.map((name, col) => (
              <th
                // 列名は重複しうるため位置をキーにする
                key={col}
                scope="col"
                // ソートボタン・幅の調整を含めても列名がアクセシブルネームになるようにする
                aria-label={name}
                aria-sort={query ? sortAttribute(query.sort, col) : undefined}
                aria-selected={isFocused(HEADER_ROW, col) || isWholeColumn(col)}
                data-active={isActiveColumn(col)}
                tabIndex={isFocused(HEADER_ROW, col) ? 0 : -1}
                data-cell={cellKey(HEADER_ROW, col)}
                className={cellClass(HEADER_ROW, col, styles.headerCell)}
                style={fixedWidth(columns.widthOf(col))}
                title={name}
                onMouseDown={(e) => pressColumnHeader(e, col)}
                onDoubleClick={(e) => {
                  // ソートボタンの連打では編集を始めない
                  if (!(e.target instanceof Element && e.target.closest("button"))) {
                    startEditing({ row: HEADER_ROW, col });
                  }
                }}
              >
                {editorFor(HEADER_ROW, col, false) ??
                  (query ? (
                    <div className={styles.headerContent}>
                      <span className={styles.headerText}>{name}</span>
                      <button
                        type="button"
                        className={styles.sortButton}
                        aria-label={`列「${name}」をソート`}
                        disabled={!query.enabled}
                        // 列の選択の操作と混ざらないようにする
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={() => query.onSortToggle(col)}
                      >
                        {sortIndicator(query.sort, col)}
                      </button>
                    </div>
                  ) : (
                    name
                  ))}
                {/* 列幅はマウスで調整する（ドラッグ・ダブルクリック） */}
                <div
                  role="button"
                  tabIndex={-1}
                  aria-label={`列「${name}」の幅を調整`}
                  className={styles.resizeHandle}
                  onMouseDown={(e) => {
                    // 列の選択を始めない
                    e.stopPropagation();
                    e.preventDefault();
                    if (e.button === 0) {
                      columns.startResize(col, e.clientX);
                    }
                  }}
                  onDoubleClick={(e) => {
                    // 列名の編集を始めない
                    e.stopPropagation();
                    fitColumn(col);
                  }}
                />
              </th>
            ))}
          </tr>
          {query && filterRowVisible && (
            <tr className={styles.row} style={{ height: `${String(LARGE_FILTER_ROW_HEIGHT)}px` }}>
              <td className={styles.indexFilterCell} style={indexStyle} />
              {header.map((name, col) => (
                <td
                  key={col}
                  className={styles.filterCell}
                  style={fixedWidth(columns.widthOf(col))}
                >
                  <FilterInput
                    ariaLabel={`列「${name}」のフィルター`}
                    column={{
                      getFilterValue: () => query.filterTexts[col] ?? "",
                      setFilterValue: (value) => query.onFilterChange(col, value),
                    }}
                  />
                </td>
              ))}
            </tr>
          )}
        </thead>
        <tbody className={styles.tbody} style={{ height: `${String(scale.domHeight)}px` }}>
          {items.map((item) => {
            const row = source.getRow(item.index);
            const top = rowDomTop(item.start, virtualOffset, domOffset);
            return (
              <tr
                key={item.index}
                className={styles.row}
                aria-busy={row === undefined ? "true" : undefined}
                aria-rowindex={item.index + 2}
                style={{
                  height: `${String(LARGE_ROW_HEIGHT)}px`,
                  transform: `translateY(${String(top)}px)`,
                  // 編集欄は内容に合わせて下の行へはみ出すため、前面に出す
                  zIndex: editing?.row === item.index ? 1 : undefined,
                }}
              >
                <th
                  scope="row"
                  role="rowheader"
                  aria-selected={isWholeRow(item.index)}
                  data-active={isActiveRow(item.index)}
                  className={styles.indexCell}
                  style={indexStyle}
                  onMouseDown={(e) => pressRowHeader(e, item.index)}
                  onContextMenu={(e) => openRowMenu(e, item.index)}
                >
                  {item.index + 1}
                </th>
                {header.map((_, col) => (
                  <td
                    key={col}
                    role="gridcell"
                    aria-selected={isSelected(item.index, col)}
                    tabIndex={isFocused(item.index, col) ? 0 : -1}
                    data-cell={cellKey(item.index, col)}
                    className={cellClass(item.index, col, styles.cell)}
                    style={fixedWidth(columns.widthOf(col))}
                    onMouseDown={(e) => pressCell(e, { row: item.index, col })}
                    onMouseEnter={() => enterCell(adjustDraggedCell({ row: item.index, col }))}
                    onDoubleClick={() => startEditing({ row: item.index, col })}
                    onContextMenu={(e) => openRowMenu(e, item.index, col)}
                  >
                    {editorFor(item.index, col, true) ??
                      (row === undefined ? (
                        <span className={styles.placeholder} aria-hidden="true" />
                      ) : (
                        <div className={styles.cellText} title={row[col] ?? ""}>
                          {row[col] ?? ""}
                        </div>
                      ))}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      <RowContextMenu
        isContextMenuOpen={rowMenu.isOpen}
        menuRef={rowMenu.ref}
        contextMenuProps={rowMenu.props}
        onSelect={(value) => {
          // 切り取り・コピー・貼り付け・値のクリアは、選択している範囲への操作（キー操作と同じ処理）
          if (isClipboardMenuValue(value)) {
            ranges[value]();
          } else {
            rowMenu.select(value);
          }
        }}
        onClose={rowMenu.close}
        count={rowMenu.count}
      />
    </div>
  );
}
