import { dragScrollStep } from "./dragScroll";

/** 表示領域は (100, 100) から幅400・高さ300、固定ヘッダーは40px、固定した行番号列は50px */
const view = { left: 100, top: 100, right: 500, bottom: 400 };
const step = (x: number, y: number) =>
  dragScrollStep({ x, y }, view, { height: 40, indexWidth: 50 });

describe("dragScrollStep（ドラッグ中の自動スクロールの向きと行数）", () => {
  test("表の中では動かない", () => {
    expect(step(300, 200)).toEqual({ rows: 0, cols: 0 });
  });

  test("下端の近くと下の外では下へ、ヘッダーの上では上へ動く", () => {
    expect(step(300, 395)).toEqual({ rows: 1, cols: 0 });
    expect(step(300, 410)).toEqual({ rows: 1, cols: 0 });
    expect(step(300, 130)).toEqual({ rows: -1, cols: 0 });
  });

  test("遠くへ出すほど速くなり、上限がある", () => {
    expect(step(300, 480).rows).toBe(3);
    expect(step(300, 10_000).rows).toBe(10);
    expect(step(300, -10_000).rows).toBe(-10);
  });

  test("固定した行番号列の上と右端の近く・外では1列ずつ動く", () => {
    expect(step(105, 200)).toEqual({ rows: 0, cols: -1 });
    expect(step(145, 200)).toEqual({ rows: 0, cols: -1 });
    expect(step(155, 200)).toEqual({ rows: 0, cols: 0 });
    expect(step(900, 200)).toEqual({ rows: 0, cols: 1 });
  });
});
