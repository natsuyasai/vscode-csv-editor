import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { useUpdateCsvArray } from "./useUpdateCsvArray";

const INITIAL = [
  ["name", "fruit"],
  ["1", "apple"],
];

const setup = (isIgnoreHeaderRow = false) => {
  const commits: string[][][] = [];
  const hook = renderHook(() => {
    const [csv, setCsv] = useState(INITIAL);
    const update = useUpdateCsvArray(
      csv,
      (next) => {
        commits.push(next);
        setCsv(next);
      },
      isIgnoreHeaderRow
    );
    return { csv, ...update };
  });
  return { hook, commits };
};

describe("useUpdateCsvArray.updateCells 表の範囲外への書き込み", () => {
  it("広げる指定がなければ、範囲外の列・行には書き込まず不揃いな行も作らない", () => {
    const { hook, commits } = setup();

    act(() =>
      void hook.result.current.updateCells([
        { rowIdx: 0, colIdx: 2, value: "x" },
        { rowIdx: 1, colIdx: 0, value: "y" },
        { rowIdx: 0, colIdx: -1, value: "z" },
      ])
    );

    expect(commits).toHaveLength(0);
    expect(hook.result.current.csv).toEqual(INITIAL);
  });

  it("広げる指定があれば、足りない列を全行に、足りない行を末尾に足す", () => {
    const { hook } = setup();

    act(() =>
      void hook.result.current.updateCells(
        [
          { rowIdx: 0, colIdx: 2, value: "x" },
          { rowIdx: 2, colIdx: 3, value: "y" },
        ],
        { expand: true }
      )
    );

    expect(hook.result.current.csv).toEqual([
      ["name", "fruit", "new column", "new column"],
      ["1", "apple", "x", ""],
      ["", "", "", ""],
      ["", "", "", "y"],
    ]);
  });

  it("広げた列と行は1回の元に戻すで消える", () => {
    const { hook, commits } = setup();
    act(() =>
      void hook.result.current.updateCells([{ rowIdx: 3, colIdx: 3, value: "x" }], { expand: true })
    );
    expect(commits).toHaveLength(1);

    act(() => hook.result.current.undo());

    expect(hook.result.current.csv).toEqual(INITIAL);
    expect(hook.result.current.isEnabledUndo).toBe(false);
  });

  it("ヘッダー行を無視している間は、先頭行にも空のセルを足す", () => {
    const { hook } = setup(true);

    act(() =>
      void hook.result.current.updateCells([{ rowIdx: 1, colIdx: 2, value: "x" }], { expand: true })
    );

    expect(hook.result.current.csv).toEqual([
      ["name", "fruit", ""],
      ["1", "apple", "x"],
    ]);
  });
});
