import { InMemoryRowSource } from "../rowSource/InMemoryRowSource";
import { deleteRowOp, insertRowOp, setCellOp, setHeaderOp } from "./largeEditOps";

/** ハンドルを 1 から振った（ファイルの行番号と同じ形の）3行 */
const source = () =>
  new InMemoryRowSource(
    ["id", "name"],
    [
      ["1", "Alice"],
      ["2", "Bob"],
      ["3", "Carol"],
    ],
    [1, 2, 3]
  );

describe("setCellOp", () => {
  it("行の1列だけを置き換え、その列だけを cols に載せた setRow を作る（元の行は変えない）", () => {
    const row = ["2", "Bob"];
    expect(setCellOp(row, 2, 1, "Bobby", 2)).toEqual({
      type: "setRow",
      handle: 2,
      row: ["2", "Bobby"],
      cols: [1],
    });
    expect(row).toEqual(["2", "Bob"]);
  });

  it("列が足りない行は空文字で列数まで埋める", () => {
    expect(setCellOp(["1"], 5, 2, "x", 3)).toEqual({
      type: "setRow",
      handle: 5,
      row: ["1", "", "x"],
      cols: [2],
    });
  });
});

describe("setHeaderOp", () => {
  it("1列だけを置き換えた setHeader を作る", () => {
    expect(setHeaderOp(["id", "name"], 1, "氏名")).toEqual({
      type: "setHeader",
      header: ["id", "氏名"],
    });
  });
});

describe("insertRowOp", () => {
  it("上に挿入するときは、その行のハンドルの直前に挿入する", () => {
    expect(insertRowOp(source(), 1, "above", -1, 2)).toEqual({
      type: "insertRows",
      beforeHandle: 2,
      handles: [-1],
      rows: [["", ""]],
    });
  });

  it("下に挿入するときは、選んだ行のハンドルの直後に挿入する（表示の次の行には頼らない）", () => {
    expect(insertRowOp(source(), 0, "below", -3, 2)).toEqual({
      type: "insertRows",
      beforeHandle: null,
      afterHandle: 1,
      handles: [-3],
      rows: [["", ""]],
    });
    const partial = { getHandle: (i: number) => (i === 0 ? 7 : undefined) };
    expect(insertRowOp(partial, 0, "below", -1, 2)).toMatchObject({ afterHandle: 7 });
  });

  it("基準の行のハンドルが分からない（未取得）ときは作らない", () => {
    expect(insertRowOp(source(), 5, "above", -1, 2)).toBeNull();
    expect(insertRowOp(source(), 5, "below", -1, 2)).toBeNull();
  });
});

describe("deleteRowOp", () => {
  it("その行のハンドルを削除する", () => {
    expect(deleteRowOp(source(), 2)).toEqual({ type: "deleteRows", handles: [3] });
  });

  it("ハンドルが分からないときは作らない", () => {
    expect(deleteRowOp(source(), 3)).toBeNull();
  });
});
