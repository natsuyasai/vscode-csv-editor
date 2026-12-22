import { compareCellValues, compareSortKeys, sortKey, type SortDirection } from "./cellSort";

const sorted = (values: string[], direction: SortDirection = "asc") =>
  [...values].sort((a, b) => compareCellValues(a, b, direction));

const sortedByKey = (values: string[], direction: SortDirection = "asc") =>
  [...values].sort((a, b) => compareSortKeys(sortKey(a), sortKey(b), direction));

describe.each([
  ["compareCellValues", sorted],
  ["sortKey / compareSortKeys", sortedByKey],
])("%s", (_name, sort) => {
  it("数値は行数に関係なく数の大小で並ぶ", () => {
    expect(sort(["10", "100", "2", "9"])).toEqual(["2", "9", "10", "100"]);
  });

  it("符号・小数・指数・3桁区切り・前後の空白がある数値も数の大小で並ぶ", () => {
    expect(
      sort(["1e3", "-1,234.5", " 7 ", "-2", "+3", ".5", "-1.5", "0", "1,000,000", "2.5E-1"])
    ).toEqual(["-1,234.5", "-2", "-1.5", "0", "2.5E-1", ".5", "+3", " 7 ", "1e3", "1,000,000"]);
  });

  it.each(["Infinity", "-Infinity", "NaN", "0x10", "1,2", "12,34", "1e400", "- 1", "１２", "."])(
    "%j は数値ではなく文字列として数値の後ろに並ぶ",
    (text) => {
      expect(sort([text, "999999"])).toEqual(["999999", text]);
      expect(sort([text, "999999"], "desc")).toEqual([text, "999999"]);
    }
  );

  it("昇順は 数値→文字列→空、降順は 文字列→数値→空（空白だけのセルも空）", () => {
    const values = ["", "b", "2", "  ", "a", "10", "　"];
    expect(sort(values)).toEqual(["2", "10", "a", "b", "", "  ", "　"]);
    expect(sort(values, "desc")).toEqual(["b", "a", "10", "2", "", "  ", "　"]);
  });

  it("文字列は大文字小文字を区別しない自然順で並ぶ", () => {
    expect(sort(["item10", "Item2", "item1", "b", "A"])).toEqual([
      "A",
      "b",
      "item1",
      "Item2",
      "item10",
    ]);
    expect(sort(["v1.10.0", "v1.9.0", "a-1", "a1", "ab", "a"])).toEqual([
      "a",
      "a-1",
      "a1",
      "ab",
      "v1.9.0",
      "v1.10.0",
    ]);
  });

  it("桁の多い数字の並びも丸めずに比べる", () => {
    expect(sort(["id9007199254740993", "id9007199254740992"])).toEqual([
      "id9007199254740992",
      "id9007199254740993",
    ]);
  });

  it("同順位は元の順（大文字小文字・表記の違いだけの値）", () => {
    expect(sort(["B", "b", "A", "a"])).toEqual(["A", "a", "B", "b"]);
    expect(sort(["1.0", "1", "-0", "0", "a007", "a7"])).toEqual([
      "-0",
      "0",
      "1.0",
      "1",
      "a007",
      "a7",
    ]);
    expect(sort(["B", "b", "A", "a"], "desc")).toEqual(["B", "b", "A", "a"]);
  });
});
