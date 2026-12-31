import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useAutoFill } from "@/hooks/useAutoFill";
import type { CellRange } from "@/utilities/cellRange";

type Cells = Array<{ rowIdx: number; colIdx: number; value: string }>;

describe("useAutoFill (選択範囲を元にする)", () => {
  const data = [
    { col0: "1", col1: "a", col2: "" },
    { col0: "3", col1: "b", col2: "" },
    { col0: "", col1: "", col2: "" },
    { col0: "", col1: "", col2: "" },
  ];
  const selection: CellRange = { startRow: 0, endRow: 1, startCol: 0, endCol: 1 };

  const fill = (selected: CellRange | null, from: [number, number], to: [number, number]) => {
    const updateCells = vi.fn<(cells: Cells) => void>();
    const onFilled = vi.fn<(range: CellRange) => void>();
    const { result } = renderHook(() =>
      useAutoFill(data, updateCells, undefined, selected, onFilled)
    );
    act(() => result.current.handleFillStart(...from));
    act(() => result.current.handleFillMove(...to));
    const inRange = (row: number, col: number) => result.current.isInFillRange(row, col);
    const preview = [inRange(0, 0), inRange(3, 1), inRange(3, 2)];
    act(() => result.current.handleFillEnd());
    return { updateCells, onFilled, preview };
  };

  it("下へは列ごとに元の値を続け、1回の更新にまとめる", () => {
    const { updateCells, onFilled, preview } = fill(selection, [1, 1], [3, 1]);
    expect(updateCells).toHaveBeenCalledTimes(1);
    expect(updateCells).toHaveBeenCalledWith([
      { rowIdx: 2, colIdx: 0, value: "5" },
      { rowIdx: 3, colIdx: 0, value: "7" },
      { rowIdx: 2, colIdx: 1, value: "a" },
      { rowIdx: 3, colIdx: 1, value: "b" },
    ]);
    expect(onFilled).toHaveBeenCalledWith({ startRow: 0, endRow: 3, startCol: 0, endCol: 1 });
    expect(preview).toEqual([true, true, false]);
  });

  it("右へは行ごとに元の値を続ける", () => {
    const { updateCells } = fill(selection, [1, 1], [1, 2]);
    expect(updateCells).toHaveBeenCalledWith([
      { rowIdx: 0, colIdx: 2, value: "1" },
      { rowIdx: 1, colIdx: 2, value: "3" },
    ]);
  });

  it("上へは元の範囲に近いセルから続ける", () => {
    const { updateCells } = fill(
      { startRow: 2, endRow: 3, startCol: 1, endCol: 1 },
      [3, 1],
      [0, 1]
    );
    expect(updateCells).toHaveBeenCalledWith([
      { rowIdx: 1, colIdx: 1, value: "" },
      { rowIdx: 0, colIdx: 1, value: "" },
    ]);
  });

  it("元の範囲の中で離しても何も書き込まない", () => {
    const { updateCells, onFilled } = fill(selection, [1, 1], [0, 0]);
    expect(updateCells).not.toHaveBeenCalled();
    expect(onFilled).not.toHaveBeenCalled();
  });

  it("選択範囲の外のハンドルから始めたときは、そのセルだけが元になる", () => {
    const { updateCells } = fill(selection, [2, 2], [3, 2]);
    expect(updateCells).toHaveBeenCalledWith([{ rowIdx: 3, colIdx: 2, value: "" }]);
  });
});

describe("useAutoFill フィルハンドルのダブルクリック", () => {
  const data = [
    { col0: "k1", col1: "1", col2: "x" },
    { col0: "k2", col1: "", col2: "y" },
    { col0: "k3", col1: "", col2: "" },
    { col0: "", col1: "", col2: "" },
    { col0: "k5", col1: "", col2: "" },
  ];

  const doubleClick = (selected: CellRange | null, at: [number, number]) => {
    const updateCells = vi.fn<(cells: Cells) => void>();
    const onFilled = vi.fn<(range: CellRange) => void>();
    const { result } = renderHook(() =>
      useAutoFill(data, updateCells, undefined, selected, onFilled)
    );
    act(() => result.current.handleFillDoubleClick(...at));
    return { updateCells, onFilled };
  };

  it("左の列の値が続いている行まで下へ埋める", () => {
    const { updateCells, onFilled } = doubleClick(null, [0, 1]);
    expect(updateCells).toHaveBeenCalledTimes(1);
    expect(updateCells).toHaveBeenCalledWith([
      { rowIdx: 1, colIdx: 1, value: "2" },
      { rowIdx: 2, colIdx: 1, value: "3" },
    ]);
    expect(onFilled).toHaveBeenCalledWith({ startRow: 0, endRow: 2, startCol: 1, endCol: 1 });
  });

  it("左の列が無ければ、右の列の値が続いている行まで埋める", () => {
    const rows = [
      { col0: "1", col1: "a" },
      { col0: "", col1: "b" },
      { col0: "", col1: "" },
    ];
    const updateCells = vi.fn<(cells: Cells) => void>();
    const { result } = renderHook(() => useAutoFill(rows, updateCells, undefined, null));
    act(() => result.current.handleFillDoubleClick(0, 0));
    expect(updateCells).toHaveBeenCalledWith([{ rowIdx: 1, colIdx: 0, value: "2" }]);
  });

  it("左右どちらの列にも続きが無ければ何もしない", () => {
    // col0 は左が無く、右（col1）の次の行は空
    expect(doubleClick(null, [0, 0]).updateCells).not.toHaveBeenCalled();
    // col2 は左（col1）の次の行が空で、右の列は無い
    expect(doubleClick(null, [0, 2]).updateCells).not.toHaveBeenCalled();
  });

  it("選択範囲の中のハンドルなら、範囲全体を元にして埋める", () => {
    const rows = [
      { col0: "a", col1: "1", col2: "p" },
      { col0: "b", col1: "2", col2: "q" },
      { col0: "c", col1: "", col2: "" },
      { col0: "d", col1: "", col2: "" },
    ];
    const updateCells = vi.fn<(cells: Cells) => void>();
    const { result } = renderHook(() =>
      useAutoFill(rows, updateCells, undefined, {
        startRow: 0,
        endRow: 1,
        startCol: 1,
        endCol: 2,
      })
    );
    act(() => result.current.handleFillDoubleClick(1, 2));
    expect(updateCells).toHaveBeenCalledWith([
      { rowIdx: 2, colIdx: 1, value: "3" },
      { rowIdx: 3, colIdx: 1, value: "4" },
      { rowIdx: 2, colIdx: 2, value: "p" },
      { rowIdx: 3, colIdx: 2, value: "q" },
    ]);
  });

  it("最後の行では何もしない", () => {
    const { updateCells } = doubleClick(null, [4, 1]);
    expect(updateCells).not.toHaveBeenCalled();
  });
});
