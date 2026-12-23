import { autoColumnWidth, clampColumnWidth } from "./columnWidth";

describe("clampColumnWidth", () => {
  test("下限より狭くせず、整数にする", () => {
    expect(clampColumnWidth(10)).toBe(50);
    expect(clampColumnWidth(120.4)).toBe(120);
  });
});

describe("autoColumnWidth", () => {
  test("内容と列名の広い方に、左右の余白・罫線・端数の分を加える", () => {
    expect(autoColumnWidth({ contentWidth: 200.2, headerWidth: 40, headerExtra: 0 })).toBe(219);
    expect(autoColumnWidth({ contentWidth: 20, headerWidth: 90, headerExtra: 24 })).toBe(132);
  });

  test("下限と上限に収める", () => {
    expect(autoColumnWidth({ contentWidth: 0, headerWidth: 0, headerExtra: 0 })).toBe(50);
    expect(autoColumnWidth({ contentWidth: 5000, headerWidth: 0, headerExtra: 0 })).toBe(600);
  });
});
