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
