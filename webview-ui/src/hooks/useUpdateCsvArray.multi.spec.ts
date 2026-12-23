import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { getRowId } from "@/utilities/rowIdentity";
import { useUpdateCsvArray } from "./useUpdateCsvArray";

const INITIAL = [
  ["a", "b", "c"],
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
];

const setup = (isIgnoreHeaderRow = false, initial = INITIAL) => {
  const hook = renderHook(() => {
    const [csv, setCsv] = useState(initial);
    return { csv, ...useUpdateCsvArray(csv, setCsv, isIgnoreHeaderRow) };
  });
  return hook.result;
};

describe("useUpdateCsvArray 複数の行・列", () => {
  it("deleteRows は指定したデータ行をまとめて消し、1回の元に戻すで戻る", () => {
    const result = setup();

    act(() => result.current.deleteRows([2, 0]));
    expect(result.current.csv).toEqual([INITIAL[0], INITIAL[2]]);

    act(() => result.current.undo());
    expect(result.current.csv).toEqual(INITIAL);
    expect(result.current.isEnabledUndo).toBe(false);
  });

  it("insertRows は空の行をまとめて挿入し、追加した行の行IDを返す", () => {
    const result = setup();
    let rowIds: string[] = [];

    act(() => {
      rowIds = result.current.insertRows(1, 2);
    });

    expect(result.current.csv).toEqual([
      INITIAL[0],
      INITIAL[1],
      ["", "", ""],
      ["", "", ""],
      INITIAL[2],
      INITIAL[3],
    ]);
    expect(rowIds).toEqual([getRowId(result.current.csv[2]), getRowId(result.current.csv[3])]);
  });

  it("空ファイルへの insertRows はヘッダー行と指定した数の行を作る", () => {
    const result = setup(false, []);

    act(() => {
      result.current.insertRows(0, 2);
    });

    expect(result.current.csv).toEqual([["new column"], [""], [""]]);
  });

  it("insertCols と deleteCols は複数の列をまとめて挿入・削除する", () => {
    const result = setup();

    act(() => result.current.insertCols(1, 2));
    expect(result.current.csv[0]).toEqual(["a", "new column", "new column", "b", "c"]);
    expect(result.current.csv[1]).toEqual(["1", "", "", "2", "3"]);

    act(() => result.current.deleteCols(0, 3));
    expect(result.current.csv[0]).toEqual(["b", "c"]);
    expect(result.current.csv[1]).toEqual(["2", "3"]);
  });

  it("updateCells は表を広げて足した行の行IDを返す", () => {
    const result = setup();
    let rowIds: string[] = [];

    act(() => {
      rowIds = result.current.updateCells([{ rowIdx: 4, colIdx: 0, value: "x" }], {
        expand: true,
      });
    });

    expect(rowIds).toEqual([getRowId(result.current.csv[4]), getRowId(result.current.csv[5])]);
  });
});
