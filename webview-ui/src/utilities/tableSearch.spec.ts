import { ROW_ID_KEY, ROW_IDX_KEY } from "@/types";
import {
  buildReplacements,
  DEFAULT_SEARCH_OPTIONS,
  findMatches,
  findRanges,
  indexAfter,
  indexAtOrAfter,
  indexBefore,
  replaceInValue,
} from "@/utilities/tableSearch";

const plain = DEFAULT_SEARCH_OPTIONS;
const caseSensitive = { ...plain, caseSensitive: true };
const wholeCell = { ...plain, wholeCell: true };

describe("findRanges", () => {
  it("既定では大文字小文字を区別せず、部分一致の範囲をすべて返す", () => {
    expect(findRanges("Apple apple", "APP", plain)).toEqual([
      [0, 3],
      [6, 9],
    ]);
  });

  it("大文字小文字を区別すると、同じ表記だけが一致する", () => {
    expect(findRanges("Apple apple", "app", caseSensitive)).toEqual([[6, 9]]);
  });

  it("セル全体の一致では、値全体が検索語と同じときだけ一致する", () => {
    expect(findRanges("Apple", "apple", wholeCell)).toEqual([[0, 5]]);
    expect(findRanges("Apple pie", "apple", wholeCell)).toEqual([]);
  });

  it("検索語は正規表現として解釈しない", () => {
    expect(findRanges("abc a.c", "a.c", plain)).toEqual([[4, 7]]);
    expect(findRanges("aaa", "(", plain)).toEqual([]);
  });

  it("検索語が空なら一致しない", () => {
    expect(findRanges("abc", "", plain)).toEqual([]);
    expect(findRanges("", "", wholeCell)).toEqual([]);
  });
});

describe("replaceInValue", () => {
  it("一致した箇所をすべて置き換える", () => {
    expect(replaceInValue("Apple apple", "apple", "kiwi", plain)).toBe("kiwi kiwi");
  });

  it("置換文字列の $& などは文字どおり扱う", () => {
    expect(replaceInValue("abc", "b", "$&$1$$", plain)).toBe("a$&$1$$c");
  });

  it("小文字化で長さが変わる文字があっても、置き換える位置がずれない", () => {
    expect(replaceInValue("İstanbul", "stan", "X", plain)).toBe("İXbul");
  });

  it("一致が無ければ値を変えない", () => {
    expect(replaceInValue("abc", "z", "x", plain)).toBe("abc");
  });
});

describe("findMatches", () => {
  const rows = [
    { [ROW_IDX_KEY]: "1", [ROW_ID_KEY]: "id1", col0: "apple", col1: "x", col2: "apple" },
    { [ROW_IDX_KEY]: "2", [ROW_ID_KEY]: "id2", col0: "x", col1: "Apple" },
  ];

  it("一致するセルの位置を行・列の順で返し、行番号や行IDは対象にしない", () => {
    expect(findMatches(rows, "apple", plain)).toEqual([
      { rowIdx: 0, colIdx: 0 },
      { rowIdx: 0, colIdx: 2 },
      { rowIdx: 1, colIdx: 1 },
    ]);
    expect(findMatches(rows, "id1", plain)).toEqual([]);
  });

  it("列数を指定すると、表示されない列（ヘッダーより多い列）は対象にしない", () => {
    expect(findMatches(rows, "apple", plain, 2)).toEqual([
      { rowIdx: 0, colIdx: 0 },
      { rowIdx: 1, colIdx: 1 },
    ]);
  });

  it("数値の0も検索できる", () => {
    expect(findMatches([{ col0: 0 }], "0", plain)).toEqual([{ rowIdx: 0, colIdx: 0 }]);
  });
});

describe("buildReplacements", () => {
  it("値が変わるセルだけを、置換後の値で返す", () => {
    const rows = [{ col0: "apple", col1: "banana" }, { col0: "Apple" }];
    const matches = findMatches(rows, "apple", plain);
    expect(buildReplacements(rows, matches, "apple", "Apple", plain)).toEqual([
      { rowIdx: 0, colIdx: 0, value: "Apple" },
    ]);
  });
});

describe("一致の移動先", () => {
  const matches = [
    { rowIdx: 0, colIdx: 1 },
    { rowIdx: 2, colIdx: 0 },
    { rowIdx: 2, colIdx: 2 },
  ];

  it("指定位置以降の最初の一致を返し、無ければ先頭に戻る", () => {
    expect(indexAtOrAfter(matches, { rowIdx: 0, colIdx: 1 })).toBe(0);
    expect(indexAtOrAfter(matches, { rowIdx: 1, colIdx: 0 })).toBe(1);
    expect(indexAtOrAfter(matches, { rowIdx: 3, colIdx: 0 })).toBe(0);
  });

  it("指定位置より後・前の一致を返し、端では反対側に回る", () => {
    expect(indexAfter(matches, { rowIdx: 2, colIdx: 0 })).toBe(2);
    expect(indexAfter(matches, { rowIdx: 2, colIdx: 2 })).toBe(0);
    expect(indexBefore(matches, { rowIdx: 2, colIdx: 0 })).toBe(0);
    expect(indexBefore(matches, { rowIdx: 0, colIdx: 1 })).toBe(2);
  });

  it("一致が無ければ -1", () => {
    expect(indexAtOrAfter([], { rowIdx: 0, colIdx: 0 })).toBe(-1);
    expect(indexAfter([], { rowIdx: 0, colIdx: 0 })).toBe(-1);
    expect(indexBefore([], { rowIdx: 0, colIdx: 0 })).toBe(-1);
  });
});
