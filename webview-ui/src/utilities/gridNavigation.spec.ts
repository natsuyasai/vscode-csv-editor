import { jumpToEdge, movePosition, tabPosition } from "./gridNavigation";

// 列0の値: 上から a,b,(空),(空),c,d,(空)
const column = ["a", "b", "", "", "c", "d", ""];
const size = { rowCount: column.length, columnCount: 3 };
const isEmpty = ({ row }: { row: number }) => column[row] === "";
const context = { size, pageRows: 3, isEmpty };
const at = (row: number, col = 0) => ({ row, col });

describe("jumpToEdge（Ctrl+矢印）", () => {
  it.each([
    ["値が続く間は、かたまりの末尾へ", 0, "down", 1],
    ["次が空なら、次の値があるセルへ", 1, "down", 4],
    ["空のセルからは、次の値があるセルへ", 2, "down", 4],
    ["この先に値がなければ、表の端へ", 5, "down", 6],
    ["上向きも同じ規則", 4, "up", 1],
    ["端では動かない", 0, "up", 0],
  ] as const)("%s", (_name, from, direction, expected) => {
    expect(jumpToEdge(at(from), direction, size, isEmpty)).toEqual(at(expected));
  });
});

describe("movePosition", () => {
  it.each([
    ["ArrowUp", false, at(0)],
    ["ArrowDown", false, at(2)],
    ["ArrowLeft", false, at(1)],
    ["ArrowRight", false, at(1, 1)],
    ["Home", false, at(1, 0)],
    ["End", false, at(1, 2)],
    ["Home", true, at(0, 0)],
    ["End", true, at(6, 2)],
    ["PageDown", false, at(4)],
    ["PageUp", false, at(0)],
    ["ArrowDown", true, at(4)],
  ])("%s (Ctrl/Cmd: %s)", (key, mod, expected) => {
    expect(movePosition(key, at(1), mod, context)).toEqual(expected);
  });

  it("移動キーでないものと、Ctrl/Cmd+PageDown（タブ切り替え）は扱わない", () => {
    expect(movePosition("a", at(1), false, context)).toBeNull();
    expect(movePosition("PageDown", at(1), true, context)).toBeNull();
  });
});

describe("tabPosition", () => {
  const single = (row: number, col: number) => ({
    startRow: row,
    endRow: row,
    startCol: col,
    endCol: col,
  });

  it("1セルの選択では右へ進み、行末では次の行の先頭へ移る", () => {
    expect(tabPosition(at(0, 0), single(0, 0), false, size)).toEqual(at(0, 1));
    expect(tabPosition(at(0, 2), single(0, 2), false, size)).toEqual(at(1, 0));
    expect(tabPosition(at(1, 0), single(1, 0), true, size)).toEqual(at(0, 2));
  });

  it("表の先頭と末尾では移動先がない（表の外へ出られる）", () => {
    expect(tabPosition(at(0, 0), single(0, 0), true, size)).toBeNull();
    expect(tabPosition(at(6, 2), single(6, 2), false, size)).toBeNull();
  });

  it("複数セルの選択中は範囲の中を巡回する", () => {
    const range = { startRow: 1, endRow: 2, startCol: 1, endCol: 2 };

    expect(tabPosition(at(1, 2), range, false, size)).toEqual(at(2, 1));
    expect(tabPosition(at(2, 2), range, false, size)).toEqual(at(1, 1));
    expect(tabPosition(at(1, 1), range, true, size)).toEqual(at(2, 2));
  });
});
