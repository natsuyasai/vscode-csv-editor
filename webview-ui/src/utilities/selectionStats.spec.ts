import {
  computeSelectionStats,
  formatStatNumber,
  parseCellNumber,
  toSelectionRect,
} from "@/utilities/selectionStats";

describe("toSelectionRect", () => {
  it("選択がなければ null", () => {
    expect(toSelectionRect(new Set())).toBeNull();
  });

  it("選択中のセルのキーを囲む矩形にする", () => {
    expect(toSelectionRect(new Set(["3-2", "1-1", "2-4"]))).toEqual({
      startRow: 1,
      endRow: 3,
      startCol: 1,
      endCol: 4,
    });
  });
});

describe("parseCellNumber", () => {
  it.each([
    ["0", 0],
    ["-12", -12],
    ["+3.5", 3.5],
    [".5", 0.5],
    [" 42 ", 42],
    ["1,234", 1234],
    ["-1,234,567.8", -1234567.8],
    ["1e3", 1000],
  ])("%j は数値 %d", (text, value) => {
    expect(parseCellNumber(text)).toBe(value);
  });

  it.each(["", "  ", "abc", "12a", "0x10", "1,23", "12,3456", "NaN", "Infinity", "1e999", "1-2"])(
    "%j は数値ではない",
    (text) => {
      expect(parseCellNumber(text)).toBeNull();
    }
  );
});

describe("computeSelectionStats", () => {
  const rows = [
    { col0: "a", col1: "10", col2: "x" },
    { col0: "b", col1: "20.5", col2: "" },
    { col0: "c", col1: "", col2: "-0.5" },
  ];

  it("矩形内のセル数と、数値の個数・合計・平均を返す", () => {
    expect(
      computeSelectionStats({ startRow: 0, endRow: 2, startCol: 1, endCol: 2 }, rows)
    ).toEqual({ cellCount: 6, numericCount: 3, sum: 30, average: 10 });
  });

  it("数値がなければ平均は null", () => {
    expect(
      computeSelectionStats({ startRow: 0, endRow: 1, startCol: 0, endCol: 0 }, rows)
    ).toEqual({ cellCount: 2, numericCount: 0, sum: 0, average: null });
  });

  it("表の外まで広がる矩形は、表の中のセルだけを数える", () => {
    expect(
      computeSelectionStats({ startRow: 2, endRow: 9, startCol: 1, endCol: 2 }, rows)
    ).toEqual({ cellCount: 2, numericCount: 1, sum: -0.5, average: -0.5 });
  });

  it("大きな範囲もスタックオーバーフローせず計算する", () => {
    const manyRows = Array.from({ length: 200_000 }, () => ({ col0: "1" }));
    expect(
      computeSelectionStats({ startRow: 0, endRow: 199_999, startCol: 0, endCol: 0 }, manyRows)
    ).toEqual({ cellCount: 200_000, numericCount: 200_000, sum: 200_000, average: 1 });
  });
});

describe("formatStatNumber", () => {
  it.each([
    [1234567, "1,234,567"],
    [0.1 + 0.2, "0.3"],
    [10 / 3, "3.3333333333"],
    [-1.5, "-1.5"],
  ])("%d は %s と表示する", (value, text) => {
    expect(formatStatNumber(value)).toBe(text);
  });
});
