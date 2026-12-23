/** 端とみなす幅（表示領域の内側）。端の近くのクリックの手ぶれで動かないよう狭くする */
const EDGE = 10;
/** この距離だけ遠くへ出すごとに、1回で進む行を1つ増やす */
const DISTANCE_PER_ROW = 40;
const MAX_ROWS_PER_STEP = 10;

/** 画面上の表示領域（スクロールバーを除く） */
export interface ViewRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** 1回の自動スクロールで範囲を広げる行・列の数（負は上・左） */
export interface DragScrollStep {
  rows: number;
  cols: number;
}

const rowsFor = (distance: number) =>
  Math.min(MAX_ROWS_PER_STEP, 1 + Math.floor(Math.max(0, distance) / DISTANCE_PER_ROW));

/** 表示領域の上と左に固定している部分の大きさ */
export interface FixedArea {
  /** 固定ヘッダーの高さ */
  height: number;
  /** 固定した行番号列の幅 */
  indexWidth: number;
}

/**
 * 範囲をドラッグで選択しているときのマウスの位置から、自動で広げる向きと大きさを決める。
 * 固定ヘッダーより上・下端の近くとその外で行、固定した行番号列より左・右端の近くとその外で列
 */
export function dragScrollStep(
  pointer: { x: number; y: number },
  view: ViewRect,
  { height, indexWidth }: FixedArea
): DragScrollStep {
  const top = view.top + height;
  const bottom = view.bottom - EDGE;
  let rows = 0;
  if (pointer.y < top) {
    rows = -rowsFor(top - pointer.y);
  } else if (pointer.y > bottom) {
    rows = rowsFor(pointer.y - bottom);
  }
  let cols = 0;
  if (pointer.x < view.left + indexWidth) {
    cols = -1;
  } else if (pointer.x > view.right - EDGE) {
    cols = 1;
  }
  return { rows, cols };
}
