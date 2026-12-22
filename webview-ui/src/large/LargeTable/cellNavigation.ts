/** 選択中のセルの位置。row はデータ行の表示位置で、ヘッダーは HEADER_ROW（-1） */
export interface CellPosition {
  row: number;
  col: number;
}

/** ヘッダー行を表す row */
export const HEADER_ROW = -1;

export interface GridBounds {
  /** データ行数（ヘッダーを除く） */
  rowCount: number;
  colCount: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * キー入力による選択の移動先を返す（移動のキーでなければ null）。
 * - 矢印キーは隣のセルへ移動し、端を越えない。先頭行の上はヘッダー
 * - Tab は右へ、行末では次の行の先頭へ。Shift+Tab はその逆（表の端では止まる）
 */
export function moveCell(
  cell: CellPosition,
  key: string,
  shiftKey: boolean,
  { rowCount, colCount }: GridBounds
): CellPosition | null {
  const lastRow = rowCount - 1;
  const lastCol = Math.max(0, colCount - 1);
  switch (key) {
    case "ArrowUp":
      return { row: Math.max(HEADER_ROW, cell.row - 1), col: cell.col };
    case "ArrowDown":
      return { row: clamp(cell.row + 1, HEADER_ROW, lastRow), col: cell.col };
    case "ArrowLeft":
      return { row: cell.row, col: Math.max(0, cell.col - 1) };
    case "ArrowRight":
      return { row: cell.row, col: Math.min(lastCol, cell.col + 1) };
    case "Tab":
      if (shiftKey) {
        if (cell.col > 0) {
          return { row: cell.row, col: cell.col - 1 };
        }
        return cell.row > HEADER_ROW ? { row: cell.row - 1, col: lastCol } : cell;
      }
      if (cell.col < lastCol) {
        return { row: cell.row, col: cell.col + 1 };
      }
      return cell.row < lastRow ? { row: cell.row + 1, col: 0 } : cell;
    default:
      return null;
  }
}

export interface NavigateOptions {
  /** Ctrl（macOS は Cmd）を押しているか */
  mod: boolean;
  /** PageUp / PageDown で移る行数（表示している行数） */
  pageRows: number;
}

/**
 * 表の中を大きく移るキーの移動先（それ以外のキーは null）。
 * - Home / End は行の先頭 / 末尾、PageUp / PageDown は表示行数分（PageUp はデータの先頭行で止まる）
 * - Ctrl(Cmd)+Home / End は表の先頭 / 末尾、Ctrl(Cmd)+矢印は表の端（全行は読めないため値の有無は調べない）
 * - データ行が無ければ行はヘッダーのまま
 */
export function navigateCell(
  cell: CellPosition,
  key: string,
  { mod, pageRows }: NavigateOptions,
  { rowCount, colCount }: GridBounds
): CellPosition | null {
  const lastRow = rowCount - 1;
  const lastCol = Math.max(0, colCount - 1);
  const firstRow = Math.min(0, lastRow);
  /** ヘッダーにいるときに上（先頭側）へ移るときは、ヘッダーに留まる */
  const topRow = cell.row === HEADER_ROW ? HEADER_ROW : firstRow;
  switch (key) {
    case "Home":
      return mod ? { row: firstRow, col: 0 } : { row: cell.row, col: 0 };
    case "End":
      return mod ? { row: lastRow, col: lastCol } : { row: cell.row, col: lastCol };
    case "PageUp":
      return mod
        ? null
        : {
            row: cell.row === HEADER_ROW ? HEADER_ROW : Math.max(0, cell.row - pageRows),
            col: cell.col,
          };
    case "PageDown":
      return mod ? null : { row: Math.min(lastRow, cell.row + pageRows), col: cell.col };
    case "ArrowUp":
      return mod ? { row: topRow, col: cell.col } : null;
    case "ArrowDown":
      return mod ? { row: lastRow, col: cell.col } : null;
    case "ArrowLeft":
      return mod ? { row: cell.row, col: 0 } : null;
    case "ArrowRight":
      return mod ? { row: cell.row, col: lastCol } : null;
    default:
      return null;
  }
}

/**
 * 横方向の範囲 [start, end) を表示領域（scrollLeft から width）に収めるためのスクロール位置
 * （収まっていれば null）。表示領域より広い列は左端を合わせる
 */
export function revealHorizontalOffset(
  start: number,
  end: number,
  scrollLeft: number,
  width: number
): number | null {
  if (width <= 0) {
    return null;
  }
  if (start < scrollLeft) {
    return start;
  }
  if (end > scrollLeft + width) {
    const next = Math.min(start, end - width);
    return next === scrollLeft ? null : next;
  }
  return null;
}

/**
 * データ行 row を表示領域に収めるための仮想スクロール位置を返す（収まっていれば null）。
 * 位置は行高×行番号の仮想座標（DOM の位置へは scrollScaling の toDomOffset で変換する）
 */
export function revealOffset(
  row: number,
  rowHeight: number,
  offset: number,
  viewportHeight: number
): number | null {
  if (row < 0) {
    return null;
  }
  const top = row * rowHeight;
  const bottom = top + rowHeight;
  if (top < offset) {
    return top;
  }
  if (bottom > offset + viewportHeight) {
    return bottom - viewportHeight;
  }
  return null;
}
