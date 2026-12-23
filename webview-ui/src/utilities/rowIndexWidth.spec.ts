import { rowIndexWidth } from "@/utilities/rowIndexWidth";

describe("rowIndexWidth", () => {
  it.each([
    [0, 40],
    [999, 40],
    [1000, 48],
    [12345, 56],
    [1000000, 72],
  ])("%i 行のときは %ipx", (rowCount, width) => {
    expect(rowIndexWidth(rowCount)).toBe(width);
  });
});
