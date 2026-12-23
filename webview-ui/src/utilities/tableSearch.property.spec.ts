import * as fc from "fast-check";
import {
  buildReplacements,
  findMatches,
  findRanges,
  indexAfter,
  indexBefore,
  replaceInValue,
  type SearchOptions,
} from "@/utilities/tableSearch";

/** 一致が起きやすいよう、少ない種類の文字（正規表現の記号・大小文字・長さが変わる文字を含む）で作る */
const charArb = fc.constantFrom("a", "A", "b", ".", "*", "$", "&", "(", "İ", "i", "Σ", "ς", "😀");
const textArb = fc.string({ unit: charArb, maxLength: 12 });
const queryArb = fc.string({ unit: charArb, minLength: 1, maxLength: 3 });
const optionsArb: fc.Arbitrary<SearchOptions> = fc.record({
  caseSensitive: fc.boolean(),
  wholeCell: fc.boolean(),
});
/** 値にも検索語にも現れない文字 */
const SENTINEL = "\u0001";

describe("tableSearch - Property-Based Tests", () => {
  it("大文字小文字を区別する部分一致の置換は、分割して結合した結果と同じ", () => {
    fc.assert(
      fc.property(textArb, queryArb, textArb, (value, query, replacement) => {
        expect(
          replaceInValue(value, query, replacement, { caseSensitive: true, wholeCell: false })
        ).toBe(value.split(query).join(replacement));
      })
    );
  });

  it("置換文字列は解釈されず、そのまま入る", () => {
    fc.assert(
      fc.property(textArb, queryArb, textArb, optionsArb, (value, query, replacement, options) => {
        expect(replaceInValue(value, query, replacement, options)).toBe(
          replaceInValue(value, query, SENTINEL, options).split(SENTINEL).join(replacement)
        );
      })
    );
  });

  it("一致の範囲は重ならずに前から順に並び、値の中に収まる", () => {
    fc.assert(
      fc.property(textArb, queryArb, optionsArb, (value, query, options) => {
        let previousEnd = 0;
        findRanges(value, query, options).forEach(([start, end]) => {
          expect(start).toBeGreaterThanOrEqual(previousEnd);
          expect(end).toBeGreaterThan(start);
          expect(end).toBeLessThanOrEqual(value.length);
          previousEnd = end;
        });
      })
    );
  });

  it("検索語そのものを含む値は、どの指定でも一致する", () => {
    fc.assert(
      fc.property(textArb, queryArb, textArb, fc.boolean(), (before, query, after, sensitive) => {
        const options = { caseSensitive: sensitive, wholeCell: false };
        expect(findRanges(before + query + after, query, options).length).toBeGreaterThan(0);
        expect(findRanges(query, query, { ...options, wholeCell: true })).toHaveLength(1);
      })
    );
  });

  it("すべて置換すると（置換後の文字が検索語を含まなければ）一致が残らない", () => {
    const rowArb = fc.record({ col0: textArb, col1: textArb });
    fc.assert(
      fc.property(
        fc.array(rowArb, { maxLength: 6 }),
        queryArb,
        optionsArb,
        (rows, query, options) => {
          const matches = findMatches(rows, query, options);
          const replaced = rows.map((row) => ({ ...row }));
          buildReplacements(rows, matches, query, SENTINEL, options).forEach((cell) => {
            replaced[cell.rowIdx][`col${cell.colIdx}` as "col0" | "col1"] = cell.value;
          });
          expect(findMatches(replaced, query, options)).toEqual([]);
        }
      )
    );
  });

  it("次の一致へ移って前へ戻ると元の一致になる", () => {
    const positionsArb = fc
      .uniqueArray(fc.integer({ min: 0, max: 50 }), { minLength: 1, maxLength: 10 })
      .map((cells) =>
        cells.sort((a, b) => a - b).map((n) => ({ rowIdx: Math.floor(n / 5), colIdx: n % 5 }))
      );
    fc.assert(
      fc.property(positionsArb, fc.nat(), (matches, seed) => {
        const start = seed % matches.length;
        const next = indexAfter(matches, matches[start]);
        expect(indexBefore(matches, matches[next])).toBe(start);
      })
    );
  });
});
