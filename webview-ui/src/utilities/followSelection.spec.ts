import { followSelection, type GridSelection } from "./followSelection";

const request = { focus: true };
/** 表示順の行IDから、(行, 列)の始点と終点を持つ選択を作る */
const select = (
  rowIds: string[],
  [anchorRow, anchorCol]: [number, number],
  [focusRow, focusCol]: [number, number] = [anchorRow, anchorCol]
): GridSelection => {
  const anchor = { row: anchorRow, col: anchorCol, rowId: rowIds[anchorRow] };
  const focus = { row: focusRow, col: focusCol, rowId: rowIds[focusRow] };
  return { anchor, focus, active: anchor, request };
};
const follow = (
  selection: GridSelection,
  prevRowIds: string[],
  rowIds: string[],
  { columnCount = 3, data = rowIds } = {}
) =>
  followSelection(selection, {
    prevRowIds,
    rowIds,
    columnCount,
    isRowInData: (rowId) => data.includes(rowId),
  });
const rowsOf = (selection: GridSelection | null) =>
  selection && [selection.anchor.row, selection.focus.row, selection.active.row];

const before = ["a", "b", "c", "d"];

describe("followSelection（並びが変わった後の選択）", () => {
  it("行が移動したら、同じ行を指し続ける", () => {
    const result = follow(select(before, [0, 1]), before, ["b", "c", "a", "d"]);

    expect(rowsOf(result)).toEqual([2, 2, 2]);
    expect(result?.anchor.col).toBe(1);
    expect(result?.request).toBe(request);
  });

  it("範囲の行がまとまったまま移動したら、範囲ごと追従する", () => {
    const result = follow(select(before, [0, 0], [1, 1]), before, ["c", "d", "a", "b"]);

    expect(rowsOf(result)).toEqual([2, 3, 2]);
    expect(result?.focus.col).toBe(1);
  });

  it("範囲の行が離れ離れになる場合は、アクティブセルの行だけを選択する", () => {
    const result = follow(select(before, [0, 0], [1, 1]), before, ["b", "c", "a", "d"]);

    expect(rowsOf(result)).toEqual([2, 2, 2]);
    expect(result?.focus.col).toBe(0);
  });

  it("フィルターで行が隠れたら選択を解除する（別の行を指さない）", () => {
    expect(follow(select(before, [1, 0]), before, ["a", "c"], { data: before })).toBeNull();
  });

  it("行が削除されたら、同じ表示位置（表の中に丸める）を選択する", () => {
    const result = follow(select(before, [3, 2]), before, ["a", "b"]);

    expect(rowsOf(result)).toEqual([1, 1, 1]);
    expect(result?.anchor.rowId).toBe("b");
  });

  it("行がまだ決まっていない位置は、新しい並びの位置として扱う", () => {
    const pending: GridSelection = {
      anchor: { row: 1, col: 0 },
      focus: { row: 2, col: 0 },
      active: { row: 1, col: 0 },
      request,
    };

    const result = follow(pending, before, ["a", "x", "y", "b"]);

    expect([result?.anchor.rowId, result?.focus.rowId]).toEqual(["x", "y"]);
  });

  it("全行を対象にした選択は、行数が変わっても全行を対象にする", () => {
    const all = { ...select(before, [0, 1], [3, 1]), coversAllRows: true };

    const result = follow(all, before, ["d", "c"]);

    expect(rowsOf(result)).toEqual([0, 1, 0]);
    expect([result?.focus.row, result?.anchor.row]).toEqual([1, 0]);
  });

  it("全列を対象にした選択は、列数が変わっても全列を対象にする", () => {
    const all = { ...select(before, [1, 0], [1, 2]), coversAllColumns: true };

    const result = follow(all, before, before, { columnCount: 5 });

    expect([result?.anchor.col, result?.focus.col]).toEqual([0, 4]);
  });

  it("列が減ったら表の中に丸め、列がなくなれば解除する", () => {
    const selection = select(before, [0, 2], [0, 2]);

    expect(follow(selection, before, before, { columnCount: 1 })?.anchor.col).toBe(0);
    expect(follow(selection, before, before, { columnCount: 0 })).toBeNull();
  });

  it("何も変わらなければ同じ選択を返す", () => {
    const selection = select(before, [1, 0], [2, 1]);

    expect(follow(selection, before, [...before])).toBe(selection);
  });
});
