import type { CellRange } from "./cellRange";
import type { CellPosition } from "./gridSelection";

export interface GridSize {
  rowCount: number;
  columnCount: number;
}

export type Direction = "up" | "down" | "left" | "right";

const STEPS: Record<Direction, CellPosition> = {
  up: { row: -1, col: 0 },
  down: { row: 1, col: 0 },
  left: { row: 0, col: -1 },
  right: { row: 0, col: 1 },
};

const ARROW_DIRECTIONS: Record<string, Direction | undefined> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

const isInside = ({ row, col }: CellPosition, { rowCount, columnCount }: GridSize) =>
  row >= 0 && row < rowCount && col >= 0 && col < columnCount;

const stepFrom = (from: CellPosition, direction: Direction): CellPosition => ({
  row: from.row + STEPS[direction].row,
  col: from.col + STEPS[direction].col,
});

/** 表の中で1セル進む（端では動かない） */
export const movedBy = (from: CellPosition, direction: Direction, size: GridSize): CellPosition => {
  const next = stepFrom(from, direction);
  return isInside(next, size) ? next : from;
};

/**
 * 表計算ソフトの Ctrl+矢印の移動先。
 * 値が続いていればそのかたまりの端へ、そうでなければ次の値があるセルか表の端へ移る
 */
export const jumpToEdge = (
  from: CellPosition,
  direction: Direction,
  size: GridSize,
  isEmpty: (position: CellPosition) => boolean
): CellPosition => {
  let current = stepFrom(from, direction);
  if (!isInside(current, size)) return from;

  const insideBlock = !isEmpty(from) && !isEmpty(current);
  for (;;) {
    const next = stepFrom(current, direction);
    // かたまりの中では次が空になる手前で、それ以外では値が見つかった所で止まる
    const reached = insideBlock ? isInside(next, size) && isEmpty(next) : !isEmpty(current);
    if (reached || !isInside(next, size)) return current;
    current = next;
  }
};

/**
 * 移動キー(矢印・Home・End・PageUp・PageDown)の移動先。
 * 扱わないキー(Ctrl/Cmd+PageUp・PageDown はタブの切り替えに残す)は null
 */
export const movePosition = (
  key: string,
  from: CellPosition,
  mod: boolean,
  {
    size,
    pageRows,
    isEmpty,
  }: { size: GridSize; pageRows: number; isEmpty: (position: CellPosition) => boolean }
): CellPosition | null => {
  const direction = ARROW_DIRECTIONS[key];
  if (direction) {
    return mod ? jumpToEdge(from, direction, size, isEmpty) : movedBy(from, direction, size);
  }
  const lastRow = size.rowCount - 1;
  switch (key) {
    case "Home":
      return { row: mod ? 0 : from.row, col: 0 };
    case "End":
      return { row: mod ? lastRow : from.row, col: size.columnCount - 1 };
    case "PageUp":
      return mod ? null : { row: Math.max(0, from.row - pageRows), col: from.col };
    case "PageDown":
      return mod ? null : { row: Math.min(lastRow, from.row + pageRows), col: from.col };
    default:
      return null;
  }
};

/**
 * Tab / Shift+Tab の移動先。複数セルの選択中は範囲の中を巡回し、
 * 1セルなら表の中を行ごとに進む。表の端を越える場合は null
 */
export const tabPosition = (
  from: CellPosition,
  range: CellRange,
  backward: boolean,
  size: GridSize
): CellPosition | null => {
  const isSingle = range.startRow === range.endRow && range.startCol === range.endCol;
  const area = isSingle
    ? { startRow: 0, endRow: size.rowCount - 1, startCol: 0, endCol: size.columnCount - 1 }
    : range;
  const width = area.endCol - area.startCol + 1;
  const count = width * (area.endRow - area.startRow + 1);
  const index = (from.row - area.startRow) * width + (from.col - area.startCol);
  let next = index + (backward ? -1 : 1);
  if (next < 0 || next >= count) {
    if (isSingle) return null;
    next = (next + count) % count;
  }
  return { row: area.startRow + Math.floor(next / width), col: area.startCol + (next % width) };
};

/**
 * Enter / Shift+Enter の移動先。複数セルの選択中は範囲の中を縦に巡回し（列の端で隣の列へ）、
 * 1セルなら上下へ移る（表の端では動かない）
 */
export const enterPosition = (
  from: CellPosition,
  range: CellRange,
  backward: boolean,
  size: GridSize
): CellPosition => {
  const isSingle = range.startRow === range.endRow && range.startCol === range.endCol;
  if (isSingle) {
    const row = Math.min(Math.max(from.row + (backward ? -1 : 1), 0), size.rowCount - 1);
    return { row, col: from.col };
  }
  const height = range.endRow - range.startRow + 1;
  const count = height * (range.endCol - range.startCol + 1);
  const index = (from.col - range.startCol) * height + (from.row - range.startRow);
  const next = (index + (backward ? -1 : 1) + count) % count;
  return { row: range.startRow + (next % height), col: range.startCol + Math.floor(next / height) };
};
