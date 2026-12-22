import { scrollLeftToReveal } from "./scrollReveal";

// 表示幅 400px、左の固定列 40px、列幅 150px
const view = { clientWidth: 400, stickyWidth: 40 };

describe("scrollLeftToReveal", () => {
  it.each([
    ["見えている列なら動かさない", 0, 40, 0],
    ["右に隠れている列は、右端が見えるところまで", 0, 340, 90],
    ["固定列の裏に隠れる列は、固定列の右に出るまで戻す", 200, 190, 150],
    ["左に隠れている列は、固定列の右に左端が来るまで戻す", 500, 40, 0],
  ])("%s", (_name, scrollLeft, cellLeft, expected) => {
    expect(scrollLeftToReveal({ ...view, scrollLeft }, { left: cellLeft, width: 150 })).toBe(
      expected
    );
  });

  it("表示幅より広い列は、左端を固定列の右にそろえる", () => {
    expect(scrollLeftToReveal({ ...view, scrollLeft: 0 }, { left: 190, width: 600 })).toBe(150);
  });
});
