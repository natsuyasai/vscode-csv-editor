import { describe, expect, it } from "vitest";
import { isInRange, toSelectionRange, unionRange } from "./cellRange";

describe("toSelectionRange: 選択状態（\"行-列\" の集合）を矩形にする", () => {
  it("選択セル全体を含む矩形になる", () => {
    expect(toSelectionRange(new Set(["3-2", "1-1", "2-1"]), null)).toEqual({
      startRow: 1,
      endRow: 3,
      startCol: 1,
      endCol: 2,
    });
  });

  it("選択が無ければフォーカス中のセル1つ", () => {
    expect(toSelectionRange(new Set(), { row: 4, col: 0 })).toEqual({
      startRow: 4,
      endRow: 4,
      startCol: 0,
      endCol: 0,
    });
  });

  it("選択もフォーカスも無ければ null", () => {
    expect(toSelectionRange(new Set(), null)).toBeNull();
  });
});

describe("矩形の演算", () => {
  const range = { startRow: 1, endRow: 2, startCol: 1, endCol: 1 };

  it("isInRange は端を含む", () => {
    expect(isInRange(range, 1, 1)).toBe(true);
    expect(isInRange(range, 2, 1)).toBe(true);
    expect(isInRange(range, 3, 1)).toBe(false);
    expect(isInRange(range, 1, 0)).toBe(false);
  });

  it("unionRange は両方を含む矩形", () => {
    expect(unionRange(range, { startRow: 0, endRow: 0, startCol: 2, endCol: 3 })).toEqual({
      startRow: 0,
      endRow: 2,
      startCol: 1,
      endCol: 3,
    });
  });
});
