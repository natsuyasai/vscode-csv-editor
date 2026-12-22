import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fillTarget, fillValues } from "./autoFill";

/*
 * 性質:
 * (a) 戻り値の数は要求した数
 * (b) 整数1つは +1 の連番（桁数に依らず正確）
 * (c) 等差の小数列は、10進で正確に続く
 * (d) 等差の列の後半から上・左へフィルすると、前半が復元できる
 * (e) 日付は1日ずつ進み、書式が保たれる
 * (f) 数字を含まない文字列は元の値の繰り返し
 * (g) 広げる範囲は元の範囲に接し、重ならない
 */

/** 10^scale 倍の整数を、小数 scale 桁の表記にする */
const decimalText = (scaled: bigint, scale: number): string => {
  const digits = (scaled < 0n ? -scaled : scaled).toString().padStart(scale + 1, "0");
  const point = digits.length - scale;
  const body = scale === 0 ? digits : `${digits.slice(0, point)}.${digits.slice(point)}`;
  return scaled < 0n ? `-${body}` : body;
};

const seriesArb = fc.record({
  start: fc.bigInt({ min: -(10n ** 20n), max: 10n ** 20n }),
  diff: fc.bigInt({ min: -1000n, max: 1000n }),
  scale: fc.nat({ max: 4 }),
  length: fc.integer({ min: 2, max: 5 }),
  count: fc.integer({ min: 1, max: 8 }),
});

const series = (start: bigint, diff: bigint, scale: number, length: number) =>
  Array.from({ length }, (_, i) => decimalText(start + diff * BigInt(i), scale));

describe("autoFill のプロパティ", () => {
  it("(a) 戻り値の数は要求した数", () => {
    fc.assert(
      fc.property(
        fc.array(fc.string(), { minLength: 1, maxLength: 4 }),
        fc.nat({ max: 20 }),
        fc.boolean(),
        (source, count, backward) => {
          expect(fillValues(source, count, backward)).toHaveLength(count);
        }
      )
    );
  });

  it("(b) 整数1つは +1 の連番", () => {
    fc.assert(
      fc.property(fc.bigInt(), fc.integer({ min: 1, max: 10 }), (start, count) => {
        expect(fillValues([String(start)], count, false)).toEqual(
          Array.from({ length: count }, (_, i) => String(start + BigInt(i + 1)))
        );
      })
    );
  });

  it("(c) 等差の小数列は正確に続く", () => {
    fc.assert(
      fc.property(seriesArb, ({ start, diff, scale, length, count }) => {
        const all = series(start, diff, scale, length + count);
        expect(fillValues(all.slice(0, length), count, false)).toEqual(all.slice(length));
      })
    );
  });

  it("(d) 等差の列の後半から戻すと前半が復元できる", () => {
    fc.assert(
      fc.property(seriesArb, ({ start, diff, scale, length, count }) => {
        const all = series(start, diff, scale, count + length);
        expect(fillValues(all.slice(count), count, true).reverse()).toEqual(all.slice(0, count));
      })
    );
  });

  it("(e) 日付は1日ずつ進み、書式が保たれる", () => {
    const day = 86_400_000;
    const format = (time: number, separator: "-" | "/") => {
      const date = new Date(time);
      const [y, m, d] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
      return separator === "-"
        ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`
        : `${y}/${m}/${d}`;
    };
    // YYYY/M/D は、先頭0の無い表記から始める
    fc.assert(
      fc.property(
        fc.integer({ min: Date.UTC(1900, 0, 1) / day, max: Date.UTC(2200, 0, 1) / day }),
        fc.constantFrom<"-" | "/">("-", "/"),
        fc.integer({ min: 1, max: 40 }),
        (start, separator, count) => {
          expect(fillValues([format(start * day, separator)], count, false)).toEqual(
            Array.from({ length: count }, (_, i) => format((start + i + 1) * day, separator))
          );
        }
      )
    );
  });

  it("(f) 数字を含まない文字列は繰り返し", () => {
    const textArb = fc.string({ unit: fc.constantFrom("a", "B", " ", "-", "あ"), maxLength: 4 });
    fc.assert(
      fc.property(
        fc.array(textArb, { minLength: 1, maxLength: 4 }),
        fc.nat({ max: 12 }),
        (source, count) => {
          expect(fillValues(source, count, false)).toEqual(
            Array.from({ length: count }, (_, i) => source[i % source.length])
          );
        }
      )
    );
  });

  it("(g) 広げる範囲は元の範囲に接し、重ならない", () => {
    const rangeArb = fc
      .record({
        startRow: fc.nat({ max: 10 }),
        startCol: fc.nat({ max: 10 }),
        height: fc.nat({ max: 3 }),
        width: fc.nat({ max: 3 }),
      })
      .map(({ startRow, startCol, height, width }) => ({
        startRow,
        endRow: startRow + height,
        startCol,
        endCol: startCol + width,
      }));
    fc.assert(
      fc.property(rangeArb, fc.nat({ max: 20 }), fc.nat({ max: 20 }), (source, row, col) => {
        const target = fillTarget(source, row, col);
        const inside =
          row >= source.startRow &&
          row <= source.endRow &&
          col >= source.startCol &&
          col <= source.endCol;
        expect(target === null).toBe(inside);
        if (target === null) return;
        const { range, vertical, backward } = target;
        if (vertical) {
          expect([range.startCol, range.endCol]).toEqual([source.startCol, source.endCol]);
          expect(backward ? range.endRow + 1 : range.startRow - 1).toBe(
            backward ? source.startRow : source.endRow
          );
          expect(backward ? range.startRow : range.endRow).toBe(row);
        } else {
          expect([range.startRow, range.endRow]).toEqual([source.startRow, source.endRow]);
          expect(backward ? range.endCol + 1 : range.startCol - 1).toBe(
            backward ? source.startCol : source.endCol
          );
          expect(backward ? range.startCol : range.endCol).toBe(col);
        }
      })
    );
  });
});
