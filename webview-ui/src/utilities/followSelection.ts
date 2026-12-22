import type { CellPosition } from "./gridSelection";

/**
 * 選択の角。rowId は指している行の実体。
 * undefined は「次の並びでの位置」を指す（行の追加など、まだ行が決まらない場合）
 */
export type SelectionCorner = CellPosition & { rowId?: string };

/**
 * 選択の状態。始点(anchor)と終点(focus)を対角にする矩形を選択する。
 * アクティブセル(文字の入力先)は、範囲を広げても始点に残る
 */
export interface GridSelection {
  anchor: SelectionCorner;
  focus: SelectionCorner;
  active: SelectionCorner;
  /** 列全体(全行)として選んだ選択。行数が変わっても全行を対象にする */
  coversAllRows?: boolean;
  /** 行全体(全列)として選んだ選択。列数が変わっても全列を対象にする */
  coversAllColumns?: boolean;
  /** この選択を作ったときに画面へ反映する内容（反映は1回だけ） */
  request: {
    /** アクティブセルへDOMのフォーカスを移すか */
    focus: boolean;
    /** 画面内へスクロールするセル */
    reveals?: "focus" | "active";
  };
}

interface View {
  /** 変更前の表示順の行ID */
  prevRowIds: readonly string[];
  /** 変更後の表示順の行ID */
  rowIds: readonly string[];
  columnCount: number;
  /** 行がデータに残っているか（表示されていないだけなら true） */
  isRowInData: (rowId: string) => boolean;
}

const clamp = (value: number, length: number) => Math.min(value, Math.max(length - 1, 0));

/** 変更前に選択していた行が、変更後もひとまとまりで同じ行の集まりになるか */
const keepsSameRows = (
  { anchor, focus }: GridSelection,
  [top, height]: [number, number],
  { prevRowIds, rowIds }: View
) => {
  // まだ行が決まっていない選択は、比べる相手がない
  if (anchor.rowId !== prevRowIds[anchor.row]) return true;
  const oldRows = prevRowIds.slice(
    Math.min(anchor.row, focus.row),
    Math.max(anchor.row, focus.row) + 1
  );
  const newRows = new Set(rowIds.slice(top, top + height));
  return oldRows.every((rowId) => newRows.has(rowId));
};

/**
 * 並び替え・フィルター・編集などで表示順が変わった後も、選択が同じ行を指すようにする。
 * - 範囲の行が離れ離れになる場合は、アクティブセルの行だけにする
 * - フィルターで隠れた場合は解除する。削除された場合は同じ表示位置にする
 */
export const followSelection = (selection: GridSelection, view: View): GridSelection | null => {
  const { rowIds, columnCount, isRowInData } = view;
  if (columnCount === 0) return null;

  let indexes: Map<string, number> | null = null;
  const indexOf = (rowId: string) => {
    indexes ??= new Map(rowIds.map((id, index) => [id, index]));
    return indexes.get(rowId);
  };
  /** 角の行の新しい表示位置。隠れた行は null、削除された行は undefined */
  const locate = ({ row, rowId }: SelectionCorner): number | null | undefined => {
    if (rowId === undefined) return clamp(row, rowIds.length);
    if (rowIds[row] === rowId) return row;
    return indexOf(rowId) ?? (isRowInData(rowId) ? null : undefined);
  };
  const cornerAt = (row: number, col: number): SelectionCorner => ({
    row,
    col: clamp(col, columnCount),
    rowId: rowIds[row],
  });
  const singleAt = (row: number, col: number): GridSelection => {
    const corner = cornerAt(row, col);
    return { anchor: corner, focus: corner, active: corner, request: selection.request };
  };

  const { anchor, focus, active } = selection;
  // 行全体の選択は、列数が変わっても全列を対象にする
  const columnOf = (corner: SelectionCorner, other: SelectionCorner) => {
    if (!selection.coversAllColumns) return corner.col;
    return corner.col <= other.col ? 0 : columnCount - 1;
  };
  const anchorCol = columnOf(anchor, focus);
  const focusCol = columnOf(focus, anchor);
  let next: GridSelection | null;
  if (selection.coversAllRows) {
    const lastRow = Math.max(rowIds.length - 1, 0);
    const isAnchorAtTop = anchor.row <= focus.row;
    next = {
      ...selection,
      anchor: cornerAt(isAnchorAtTop ? 0 : lastRow, anchorCol),
      focus: cornerAt(isAnchorAtTop ? lastRow : 0, focusCol),
      active: cornerAt(locate(active) ?? clamp(active.row, rowIds.length), active.col),
    };
  } else {
    const anchorRow = locate(anchor);
    if (anchorRow === null || rowIds.length === 0) return null;
    if (anchorRow === undefined) return singleAt(clamp(anchor.row, rowIds.length), anchor.col);

    const focusRow = locate(focus);
    const height = Math.abs(focus.row - anchor.row) + 1;
    const isStillRectangle =
      typeof focusRow === "number" &&
      Math.abs(focusRow - anchorRow) + 1 === height &&
      keepsSameRows(selection, [Math.min(anchorRow, focusRow), height], view);
    const activeRow = locate(active) ?? anchorRow;
    if (!isStillRectangle) return singleAt(activeRow, active.col);

    next = {
      ...selection,
      anchor: cornerAt(anchorRow, anchorCol),
      focus: cornerAt(focusRow, focusCol),
      active: cornerAt(activeRow, active.col),
    };
  }

  const isUnchanged = (["anchor", "focus", "active"] as const).every(
    (key) =>
      next[key].row === selection[key].row &&
      next[key].col === selection[key].col &&
      next[key].rowId === selection[key].rowId
  );
  return isUnchanged ? selection : next;
};
