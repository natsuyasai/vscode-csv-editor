import { fitMenuPosition } from "@/utilities/menuPosition";

const viewport = { width: 800, height: 600 };
const menu = { width: 200, height: 100 };

describe("fitMenuPosition", () => {
  it("画面に収まる場合は指定の位置のまま", () => {
    expect(fitMenuPosition({ top: 50, left: 60 }, menu, viewport)).toEqual({ top: 50, left: 60 });
  });

  it("右端を超える場合は左へずらす", () => {
    expect(fitMenuPosition({ top: 50, left: 750 }, menu, viewport)).toEqual({
      top: 50,
      left: 596,
    });
  });

  it("下端を超える場合はクリック位置の上側に開く", () => {
    expect(fitMenuPosition({ top: 580, left: 60 }, menu, viewport)).toEqual({
      top: 480,
      left: 60,
    });
  });

  it("上側にも収まらない場合は画面内に押し込む", () => {
    expect(fitMenuPosition({ top: 80, left: 60 }, { width: 200, height: 560 }, viewport)).toEqual({
      top: 36,
      left: 60,
    });
  });

  it("画面より大きいメニューは左上の余白に合わせる", () => {
    expect(fitMenuPosition({ top: 80, left: 60 }, { width: 900, height: 700 }, viewport)).toEqual({
      top: 4,
      left: 4,
    });
  });
});
