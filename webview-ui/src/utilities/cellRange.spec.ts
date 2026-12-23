import { describe, expect, it } from "vitest";
import { isInRange, unionRange } from "./cellRange";

describe("矩形の演算", () => {
  const range = { startRow: 1, endRow: 2, startCol: 1, endCol: 1 };

  it("isInRange は端を含む", () => {
    expect(isInRange(range, 1, 1)).toBe(true);
    expect(isInRange(range, 2, 1)).toBe(true);
    expect(isInRange(range, 3, 1)).toBe(false);
    expect(isInRange(range, 1, 0)).toBe(false);
  });

  it("unionRange は両方を含む矩形", () => {
    expect(unionRange(range, { startRow: 0, endRow: 0, startCol: 2, endCol: 3 })).toEqual({
      startRow: 0,
      endRow: 2,
      startCol: 1,
      endCol: 3,
    });
  });
});
