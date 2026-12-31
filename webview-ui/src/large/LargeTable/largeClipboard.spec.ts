import {
  buildAppendOp,
  buildClearOps,
  buildPasteOps,
  planPaste,
  sliceRangeRows,
  type PastePlan,
} from "./largeClipboard";

const bounds = { rowCount: 10, colCount: 4 };

/** 起点のセル1つの選択 */
const cell = (row: number, col: number) => ({
  startRow: row,
  endRow: row + 1,
  startCol: col,
  endCol: col + 1,
});

/** 貼り付ける値を行ごとに並べる */
const valuesOf = (plan: PastePlan | null) =>
  plan ? Array.from({ length: plan.height }, (_, i) => plan.rowValues(i)) : null;

describe("planPaste（貼り付ける範囲）", () => {
  // 仕様変更: 起点ではなく選択した範囲を受け取り、範囲の大きさに合わせて繰り返す
  test("1セルの選択には、起点から値の行数・列数の範囲に貼り付ける", () => {
    const plan = planPaste(
      cell(2, 1),
      [
        ["a", "b"],
        ["c", "d"],
      ],
      bounds
    );
    expect(plan).toMatchObject({
      startRow: 2,
      endRow: 4,
      appendRows: 0,
      startCol: 1,
      height: 2,
      width: 2,
      cellCount: 4,
      truncatedColumns: false,
    });
    expect(valuesOf(plan)).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  test("値1つは選択した範囲のすべてのセルに入れる", () => {
    const plan = planPaste({ startRow: 1, endRow: 3, startCol: 0, endCol: 3 }, [["x"]], bounds);
    expect(plan).toMatchObject({ height: 2, width: 3, cellCount: 6, appendRows: 0 });
    expect(valuesOf(plan)).toEqual([
      ["x", "x", "x"],
      ["x", "x", "x"],
    ]);
  });

  test("選択が値の行数・列数の整数倍なら繰り返す", () => {
    const plan = planPaste(
      { startRow: 0, endRow: 4, startCol: 0, endCol: 4 },
      [
        ["a", "b"],
        ["c", "d"],
      ],
      bounds
    );
    expect(valuesOf(plan)).toEqual([
      ["a", "b", "a", "b"],
      ["c", "d", "c", "d"],
      ["a", "b", "a", "b"],
      ["c", "d", "c", "d"],
    ]);
  });

  test("行・列のどちらかが整数倍でなければ、左上から1回だけ貼り付ける", () => {
    const plan = planPaste(
      { startRow: 0, endRow: 3, startCol: 0, endCol: 4 },
      [
        ["a", "b"],
        ["c", "d"],
      ],
      bounds
    );
    expect(plan).toMatchObject({ height: 2, width: 2, cellCount: 4 });
  });

  // 仕様変更: 末尾を超える行は切り詰めず、追加する
  test("末尾の行を超える分は追加する行にする", () => {
    const plan = planPaste(cell(8, 0), [["1"], ["2"], ["3"], ["4"]], bounds);
    expect(plan).toMatchObject({
      startRow: 8,
      endRow: 10,
      appendRows: 2,
      height: 4,
      cellCount: 4,
    });
    expect(valuesOf(plan)).toEqual([["1"], ["2"], ["3"], ["4"]]);
  });

  test("右端の列を超える分は切り詰める（列は追加しない）", () => {
    const plan = planPaste(cell(0, 2), [["a", "b", "c", "d"], ["e"]], bounds);
    expect(plan).toMatchObject({ width: 2, cellCount: 3, truncatedColumns: true });
    expect(valuesOf(plan)).toEqual([["a", "b"], ["e"]]);
  });

  test("貼り付ける値が無い・表の外なら null", () => {
    expect(planPaste(cell(0, 0), [], bounds)).toBeNull();
    expect(planPaste(cell(10, 0), [["a"]], bounds)).toBeNull();
    expect(planPaste(cell(0, 4), [["a"]], bounds)).toBeNull();
  });

  test("数十万行の貼り付けでも例外を出さずにセル数を数える（上限の判定は呼び出し側）", () => {
    const values = Array.from({ length: 300_000 }, () => ["x"]);
    const plan = planPaste(cell(0, 0), values, { rowCount: 5_000_000, colCount: 4 });
    expect(plan).toMatchObject({ startRow: 0, endRow: 300_000, cellCount: 300_000, width: 1 });
  });

  test("巨大な選択への繰り返しは、値を並べずにセル数を数える", () => {
    const plan = planPaste({ startRow: 0, endRow: 5_000_000, startCol: 0, endCol: 4 }, [["x"]], {
      rowCount: 5_000_000,
      colCount: 4,
    });
    expect(plan).toMatchObject({ height: 5_000_000, cellCount: 20_000_000 });
  });
});

describe("buildAppendOp（末尾に追加する行）", () => {
  test("貼り付ける列に値を置き、ほかの列は空の行を末尾に追加する insertRows を作る", () => {
    expect(buildAppendOp([["a", "b"], ["c"]], 1, [-5, -6], 4)).toEqual({
      type: "insertRows",
      beforeHandle: null,
      handles: [-5, -6],
      rows: [
        ["", "a", "b", ""],
        ["", "c", "", ""],
      ],
    });
  });
});

describe("buildPasteOps（行の置き換え）", () => {
  const plan = { startCol: 1, values: [["X", "Y"], ["Z"]] };

  test("対象の行ごとに、貼り付けたセルを置き換えた行全体の setRow を作る", () => {
    const ops = buildPasteOps(
      {
        rows: [
          ["1", "a", "b", "c"],
          ["2", "d", "e", "f"],
        ],
        handles: [11, 12],
      },
      plan,
      4
    );
    expect(ops).toEqual([
      { type: "setRow", handle: 11, row: ["1", "X", "Y", "c"], cols: [1, 2] },
      { type: "setRow", handle: 12, row: ["2", "Z", "e", "f"], cols: [1] },
    ]);
  });

  test("列が足りない行は空のセルで列数まで埋める", () => {
    const ops = buildPasteOps({ rows: [["1"], ["2", "d"]], handles: [11, 12] }, plan, 4);
    expect(ops).toEqual([
      { type: "setRow", handle: 11, row: ["1", "X", "Y", ""], cols: [1, 2] },
      { type: "setRow", handle: 12, row: ["2", "Z", "", ""], cols: [1] },
    ]);
  });

  test("内容が変わらない行の op は作らない", () => {
    const ops = buildPasteOps(
      {
        rows: [
          ["1", "X", "Y", "c"],
          ["2", "d", "e", "f"],
        ],
        handles: [11, 12],
      },
      plan,
      4
    );
    expect(ops).toEqual([{ type: "setRow", handle: 12, row: ["2", "Z", "e", "f"], cols: [1] }]);
  });

  test("取り寄せた行が足りなければ（行が減った）その行までにする", () => {
    const ops = buildPasteOps({ rows: [["1", "a", "b", "c"]], handles: [11] }, plan, 4);
    expect(ops).toEqual([{ type: "setRow", handle: 11, row: ["1", "X", "Y", "c"], cols: [1, 2] }]);
  });
});

describe("範囲の消去・切り取り", () => {
  const target = {
    rows: [["1", "a", "b"], ["2"], ["3", "", ""]],
    handles: [11, 12, 13],
  };

  test("範囲の列で切り、列が足りない分は空のセルにする", () => {
    expect(sliceRangeRows(target.rows, { startCol: 1, endCol: 3 })).toEqual([
      ["a", "b"],
      ["", ""],
      ["", ""],
    ]);
  });

  test("範囲の列を空にする setRow を作り、空にするものが無い行は書き換えない", () => {
    expect(buildClearOps(target, { startCol: 1, endCol: 3 }, 3)).toEqual([
      { type: "setRow", handle: 11, row: ["1", "", ""], cols: [1, 2] },
    ]);
  });
});
