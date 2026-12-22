import {
  HEADER_ROW,
  moveCell,
  revealOffset,
  navigateCell,
  revealHorizontalOffset,
} from "./cellNavigation";

const bounds = { rowCount: 5, colCount: 3 };

describe("moveCell", () => {
  it.each([
    ["ArrowDown", { row: 1, col: 1 }, { row: 2, col: 1 }],
    ["ArrowUp", { row: 1, col: 1 }, { row: 0, col: 1 }],
    ["ArrowLeft", { row: 1, col: 1 }, { row: 1, col: 0 }],
    ["ArrowRight", { row: 1, col: 1 }, { row: 1, col: 2 }],
  ])("%s で隣のセルへ移動する", (key, from, to) => {
    expect(moveCell(from, key, false, bounds)).toEqual(to);
  });

  it.each([
    ["ArrowDown", { row: 4, col: 1 }],
    ["ArrowLeft", { row: 1, col: 0 }],
    ["ArrowRight", { row: 1, col: 2 }],
    ["ArrowUp", { row: HEADER_ROW, col: 1 }],
  ])("%s で端を越えない", (key, at) => {
    expect(moveCell(at, key, false, bounds)).toEqual(at);
  });

  it("先頭行で ArrowUp を押すとヘッダーへ、ヘッダーで ArrowDown を押すと先頭行へ移動する", () => {
    expect(moveCell({ row: 0, col: 2 }, "ArrowUp", false, bounds)).toEqual({
      row: HEADER_ROW,
      col: 2,
    });
    expect(moveCell({ row: HEADER_ROW, col: 2 }, "ArrowDown", false, bounds)).toEqual({
      row: 0,
      col: 2,
    });
  });

  it("Tab は右へ移動し、行末では次の行の先頭へ移る", () => {
    expect(moveCell({ row: 1, col: 0 }, "Tab", false, bounds)).toEqual({ row: 1, col: 1 });
    expect(moveCell({ row: 1, col: 2 }, "Tab", false, bounds)).toEqual({ row: 2, col: 0 });
    expect(moveCell({ row: HEADER_ROW, col: 2 }, "Tab", false, bounds)).toEqual({
      row: 0,
      col: 0,
    });
    expect(moveCell({ row: 4, col: 2 }, "Tab", false, bounds)).toEqual({ row: 4, col: 2 });
  });

  it("Shift+Tab は左へ移動し、行頭では前の行の末尾へ移る", () => {
    expect(moveCell({ row: 1, col: 1 }, "Tab", true, bounds)).toEqual({ row: 1, col: 0 });
    expect(moveCell({ row: 1, col: 0 }, "Tab", true, bounds)).toEqual({ row: 0, col: 2 });
    expect(moveCell({ row: 0, col: 0 }, "Tab", true, bounds)).toEqual({ row: HEADER_ROW, col: 2 });
    expect(moveCell({ row: HEADER_ROW, col: 0 }, "Tab", true, bounds)).toEqual({
      row: HEADER_ROW,
      col: 0,
    });
  });

  it("行が無いときはヘッダーの中だけを移動する", () => {
    const empty = { rowCount: 0, colCount: 3 };
    expect(moveCell({ row: HEADER_ROW, col: 0 }, "ArrowDown", false, empty)).toEqual({
      row: HEADER_ROW,
      col: 0,
    });
    expect(moveCell({ row: HEADER_ROW, col: 2 }, "Tab", false, empty)).toEqual({
      row: HEADER_ROW,
      col: 2,
    });
  });

  it("移動のキーでなければ null を返す", () => {
    expect(moveCell({ row: 1, col: 1 }, "Enter", false, bounds)).toBeNull();
    expect(moveCell({ row: 1, col: 1 }, "a", false, bounds)).toBeNull();
  });
});

describe("revealOffset", () => {
  // 行の高さ 40px・表示領域 200px（5行分）
  it("表示領域の中にある行ならスクロールしない（null）", () => {
    expect(revealOffset(3, 40, 0, 200)).toBeNull();
    expect(revealOffset(4, 40, 0, 200)).toBeNull();
  });

  it("下にはみ出す行は、その行の下端が表示領域の下端に来る位置を返す", () => {
    expect(revealOffset(5, 40, 0, 200)).toBe(40);
    expect(revealOffset(999_999, 40, 0, 200)).toBe(999_999 * 40 + 40 - 200);
  });

  it("上にはみ出す行は、その行の上端が表示領域の上端に来る位置を返す", () => {
    expect(revealOffset(2, 40, 100, 200)).toBe(80);
  });

  it("ヘッダーは固定表示なのでスクロールしない", () => {
    expect(revealOffset(HEADER_ROW, 40, 400, 200)).toBeNull();
  });
});

describe("navigateCell（移動のキー）", () => {
  const bounds = { rowCount: 100, colCount: 5 };
  const from = { row: 30, col: 2 };
  const go = (key: string, mod = false, cell = from, grid = bounds) =>
    navigateCell(cell, key, { mod, pageRows: 10 }, grid);

  test("Home / End は行の先頭 / 末尾", () => {
    expect(go("Home")).toEqual({ row: 30, col: 0 });
    expect(go("End")).toEqual({ row: 30, col: 4 });
  });

  test("PageUp / PageDown は表示行数分だけ移り、先頭と末尾の行で止まる", () => {
    expect(go("PageUp")).toEqual({ row: 20, col: 2 });
    expect(go("PageDown")).toEqual({ row: 40, col: 2 });
    expect(go("PageUp", false, { row: 3, col: 2 })).toEqual({ row: 0, col: 2 });
    expect(go("PageDown", false, { row: 95, col: 2 })).toEqual({ row: 99, col: 2 });
  });

  test("ヘッダーからの PageDown はデータ行へ移り、PageUp はヘッダーに留まる", () => {
    const header = { row: HEADER_ROW, col: 1 };
    expect(go("PageDown", false, header)).toEqual({ row: 9, col: 1 });
    expect(go("PageUp", false, header)).toEqual(header);
  });

  test("Ctrl(Cmd)+Home / End は表の先頭 / 末尾", () => {
    expect(go("Home", true)).toEqual({ row: 0, col: 0 });
    expect(go("End", true)).toEqual({ row: 99, col: 4 });
  });

  test("Ctrl(Cmd)+矢印は表の端まで移る", () => {
    expect(go("ArrowUp", true)).toEqual({ row: 0, col: 2 });
    expect(go("ArrowDown", true)).toEqual({ row: 99, col: 2 });
    expect(go("ArrowLeft", true)).toEqual({ row: 30, col: 0 });
    expect(go("ArrowRight", true)).toEqual({ row: 30, col: 4 });
    expect(go("ArrowUp", true, { row: HEADER_ROW, col: 2 })).toEqual({ row: HEADER_ROW, col: 2 });
  });

  test("データ行が無ければヘッダーに留まる", () => {
    const header = { row: HEADER_ROW, col: 1 };
    const empty = { rowCount: 0, colCount: 5 };
    expect(go("End", true, header, empty)).toEqual({ row: HEADER_ROW, col: 4 });
    expect(go("Home", true, header, empty)).toEqual({ row: HEADER_ROW, col: 0 });
    expect(go("PageDown", false, header, empty)).toEqual(header);
  });

  test("移動のキーでなければ null（Ctrl+PageUp / PageDown は VSCode のタブ切り替え）", () => {
    expect(go("ArrowUp")).toBeNull();
    expect(go("a", true)).toBeNull();
    expect(go("PageUp", true)).toBeNull();
    expect(go("PageDown", true)).toBeNull();
  });
});

describe("revealHorizontalOffset（横方向に表示するスクロール位置）", () => {
  test("収まっていれば null", () => {
    expect(revealHorizontalOffset(100, 250, 0, 400)).toBeNull();
  });

  test("左に隠れていれば左端、右に隠れていれば右端を合わせる", () => {
    expect(revealHorizontalOffset(100, 250, 200, 400)).toBe(100);
    expect(revealHorizontalOffset(500, 650, 0, 400)).toBe(250);
  });

  test("表示領域より広い列は左端を合わせる", () => {
    expect(revealHorizontalOffset(500, 1100, 0, 400)).toBe(500);
    expect(revealHorizontalOffset(500, 1100, 500, 400)).toBeNull();
  });

  test("表示領域の幅が分からなければ null", () => {
    expect(revealHorizontalOffset(500, 650, 0, 0)).toBeNull();
  });
});
