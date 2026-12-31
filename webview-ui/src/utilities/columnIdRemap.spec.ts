import { remapColumnIds } from "./columnIdRemap";
import { remapOnMove, shiftOnDelete, shiftOnInsert } from "./indexKeyRemap";

describe("remapColumnIds", () => {
  const sorting = [
    { id: "col2", desc: true },
    { id: "col0", desc: false },
  ];

  it("列の挿入に合わせて列IDをずらし、並び順を保つ", () => {
    expect(remapColumnIds(sorting, (keys) => shiftOnInsert(keys, 1))).toEqual([
      { id: "col3", desc: true },
      { id: "col0", desc: false },
    ]);
  });

  it("削除された列の項目は取り除く", () => {
    expect(remapColumnIds(sorting, (keys) => shiftOnDelete(keys, 0))).toEqual([
      { id: "col1", desc: true },
    ]);
  });

  it("列の移動に合わせて列IDを付け替える", () => {
    expect(remapColumnIds(sorting, (keys) => remapOnMove(keys, 0, 2))).toEqual([
      { id: "col1", desc: true },
      { id: "col2", desc: false },
    ]);
  });

  it("変化がなければ同じ配列を返す", () => {
    expect(remapColumnIds(sorting, (keys) => shiftOnInsert(keys, 5))).toBe(sorting);
  });

  it("列ID以外の項目はそのまま残す", () => {
    const items = [{ id: "index", value: "x" }];
    expect(remapColumnIds(items, (keys) => shiftOnDelete(keys, 0))).toBe(items);
  });
});
