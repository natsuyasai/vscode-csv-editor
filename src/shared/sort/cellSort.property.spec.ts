import * as fc from "fast-check";
import { compareCellValues, compareSortKeys, sortKey, type SortDirection } from "./cellSort";

/*
 * 性質:
 * (a) キーの比較（compareSortKeys）は、値の比較（compareCellValues）と符号が一致する（昇順・降順とも）
 * (b) compareCellValues は全順序（反対称・推移）
 * (c) 空（空白だけを含む）は、昇順でも降順でも空でない値より後ろ
 * (d) 数値の表記は、数の大小で並ぶ
 * (e) 同じ接頭辞を持つ数字の並びは、数の大小で並ぶ
 */

const charArb = fc.constantFrom(
  ...["a", "B", "b", "e", "0", "1", "9", ".", ",", "+", "-", " ", "\u0000", "あ", "Ａ", "￿", "/"]
);
const textArb = fc.string({ unit: charArb, maxLength: 7 });
const finiteArb = fc.double({ noNaN: true, noDefaultInfinity: true });
const numberTextArb = fc.oneof(
  finiteArb.map(String),
  fc.integer().map(String),
  fc.integer().map((n) => n.toLocaleString("en-US")),
  fc.integer({ min: -2000, max: 2000 }).map((n) => (n / 100).toFixed(2))
);
const valueArb = fc.oneof(textArb, numberTextArb, fc.constantFrom("", " ", "item2", "item10"));
const directionArb = fc.constantFrom<SortDirection>("asc", "desc");

describe("cellSort のプロパティ", () => {
  it("(a) キーの比較は値の比較と一致する", () => {
    fc.assert(
      fc.property(valueArb, valueArb, directionArb, (a, b, direction) => {
        expect(Math.sign(compareSortKeys(sortKey(a), sortKey(b), direction))).toBe(
          Math.sign(compareCellValues(a, b, direction))
        );
      }),
      { numRuns: 5000 }
    );
  });

  it("(b) 比較は反対称で推移的", () => {
    fc.assert(
      fc.property(valueArb, valueArb, valueArb, directionArb, (a, b, c, direction) => {
        const ab = Math.sign(compareCellValues(a, b, direction));
        const ba = Math.sign(compareCellValues(b, a, direction));
        expect(ab + ba).toBe(0);
        const [x, y, z] = [a, b, c].sort((p, q) => compareCellValues(p, q, direction));
        expect(compareCellValues(x, y, direction)).toBeLessThanOrEqual(0);
        expect(compareCellValues(y, z, direction)).toBeLessThanOrEqual(0);
        expect(compareCellValues(x, z, direction)).toBeLessThanOrEqual(0);
      }),
      { numRuns: 3000 }
    );
  });

  it("(c) 空は昇順でも降順でも末尾", () => {
    const blankArb = fc.constantFrom("", " ", "  ", "\t", "　");
    fc.assert(
      fc.property(blankArb, valueArb, directionArb, (blank, value, direction) => {
        fc.pre(value.trim() !== "");
        expect(compareCellValues(blank, value, direction)).toBeGreaterThan(0);
        expect(compareSortKeys(sortKey(blank), sortKey(value), direction)).toBeGreaterThan(0);
      })
    );
  });

  it("(d) 数値の表記は数の大小で並ぶ", () => {
    fc.assert(
      fc.property(finiteArb, finiteArb, (x, y) => {
        const expected = x === y ? 0 : x < y ? -1 : 1;
        expect(Math.sign(compareCellValues(String(x), String(y), "asc"))).toBe(expected);
        expect(Math.sign(compareSortKeys(sortKey(String(x)), sortKey(String(y)), "asc"))).toBe(
          expected
        );
      }),
      { numRuns: 2000 }
    );
  });

  it("(e) 同じ接頭辞を持つ数字の並びは数の大小で並ぶ", () => {
    const bigArb = fc.bigInt({ min: 0n, max: 10n ** 30n });
    fc.assert(
      fc.property(bigArb, bigArb, (x, y) => {
        const expected = x === y ? 0 : x < y ? -1 : 1;
        const a = `item${x}`;
        const b = `item${y}`;
        expect(Math.sign(compareCellValues(a, b, "asc"))).toBe(expected);
        expect(Math.sign(compareSortKeys(sortKey(a), sortKey(b), "asc"))).toBe(expected);
      })
    );
  });
});
