import { fitColumnWidth, measureContentWidth } from "./autoColumnWidth";

describe("fitColumnWidth", () => {
  it.each([
    ["一番広い内容に余白を足して切り上げる", [40, 120.4, 80], 123],
    ["内容が狭くても下限より狭くしない", [10], 50],
    ["内容が広くても上限より広くしない", [2000], 600],
    ["内容がなければ下限", [], 50],
  ])("%s", (_name, widths, expected) => {
    expect(fitColumnWidth(widths)).toBe(expected);
  });
});

describe("measureContentWidth", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("折り返さない場合の文字の幅に、要素の余白と枠を足す", () => {
    const measured: Array<[string, string]> = [];
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement
    ) {
      measured.push([this.textContent ?? "", this.style.whiteSpace]);
      return { width: 100 } as DOMRect;
    });
    const cell = document.createElement("div");
    cell.style.padding = "0 8px";
    cell.style.borderStyle = "solid";
    cell.style.borderWidth = "1px";
    cell.textContent = "abc\ndef";
    document.body.appendChild(cell);

    expect(measureContentWidth(cell)).toBe(118);
    expect(measured).toEqual([["abc\ndef", "pre"]]);
    // 計測に使った要素は残さない
    expect(document.body.children).toHaveLength(1);
    cell.remove();
  });
});
