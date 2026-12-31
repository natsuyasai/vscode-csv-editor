import * as fc from "fast-check";
import { mergeRow } from "./mergeRow";

describe("mergeRow", () => {
  it("cols が無ければ行全体に置き換える", () => {
    expect(mergeRow(["a", "b", "c"], { type: "setRow", handle: 1, row: ["x"] })).toEqual(["x"]);
  });

  it("cols の列だけを置き換え、残りは今の行のままにする", () => {
    const op = { type: "setRow" as const, handle: 1, row: ["old", "new"], cols: [1] };
    expect(mergeRow(["now", "b", "c"], op)).toEqual(["now", "new", "c"]);
  });

  it("足りない列は空のセルで埋める", () => {
    const op = { type: "setRow" as const, handle: 1, row: ["a", "", "", "x"], cols: [3] };
    expect(mergeRow(["a"], op)).toEqual(["a", "", "", "x"]);
  });

  it("別々の列の編集は、どちらも古い行を元にしていても、当てる順番によらず両方残る", () => {
    const row = fc.array(fc.string({ maxLength: 2 }), { minLength: 4, maxLength: 4 });
    fc.assert(
      fc.property(row, row, row, fc.subarray([0, 1, 2, 3]), (base, first, second, cols) => {
        const rest = [0, 1, 2, 3].filter((col) => !cols.includes(col));
        const a = { type: "setRow" as const, handle: 1, row: first, cols };
        const b = { type: "setRow" as const, handle: 1, row: second, cols: rest };
        const expected = base.map((_, col) => (cols.includes(col) ? first[col] : second[col]));
        expect(mergeRow(mergeRow(base, a), b)).toEqual(expected);
        expect(mergeRow(mergeRow(base, b), a)).toEqual(expected);
      })
    );
  });
});
