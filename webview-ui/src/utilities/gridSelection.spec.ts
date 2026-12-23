import { clampRange, rangeArea, rangeBetween } from "./gridSelection";

describe("選択範囲の矩形", () => {
  it("始点と終点のどちらが手前でも同じ矩形になる", () => {
    const expected = { startRow: 1, endRow: 3, startCol: 0, endCol: 2 };

    expect(rangeBetween({ row: 1, col: 0 }, { row: 3, col: 2 })).toEqual(expected);
    expect(rangeBetween({ row: 3, col: 2 }, { row: 1, col: 0 })).toEqual(expected);
    expect(rangeBetween({ row: 3, col: 0 }, { row: 1, col: 2 })).toEqual(expected);
  });

  it("セル数は面積で数える", () => {
    expect(rangeArea({ startRow: 0, endRow: 99999, startCol: 0, endCol: 9 })).toBe(1_000_000);
  });

  it("表より外にはみ出した部分を除き、重ならなければ null", () => {
    const range = { startRow: 1, endRow: 5, startCol: 1, endCol: 5 };

    expect(clampRange(range, 3, 4)).toEqual({ startRow: 1, endRow: 2, startCol: 1, endCol: 3 });
    expect(clampRange(range, 1, 4)).toBeNull();
    expect(clampRange(range, 3, 1)).toBeNull();
  });
});
