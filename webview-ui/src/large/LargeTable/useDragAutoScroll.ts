import { useEffect, useRef, type RefObject } from "react";
import type { CellPosition, GridBounds } from "./cellNavigation";
import { dragScrollStep, type DragScrollStep } from "./dragScroll";
import type { LargeSelection } from "./useLargeSelection";

/** 自動で範囲を広げる間隔（ms） */
const INTERVAL_MS = 50;
const STILL: DragScrollStep = { rows: 0, cols: 0 };
const clamp = (value: number, max: number) => Math.min(max, Math.max(0, value));

export interface UseDragAutoScrollOptions {
  scrollRef: RefObject<HTMLElement | null>;
  headerHeight: number;
  /** 固定した行番号列の幅 */
  indexWidth: number;
  cursor: LargeSelection;
  bounds: GridBounds;
}

/**
 * 範囲をドラッグで選択しているときに表の端や外へマウスを動かしたら、選択を広げ続ける。
 * 選択中のセルを動かすと、表はそのセルが見える位置までスクロールする（キー操作と同じ仕組み）。
 * 戻り値は、自動で広げている向きについて、マウスの下のセルを無視するための関数
 */
export function useDragAutoScroll(options: UseDragAutoScrollOptions) {
  // タイマーとイベントのリスナーから、最新の描画の状態を参照する
  const latestRef = useRef(options);
  latestRef.current = options;
  const stepRef = useRef<DragScrollStep>(STILL);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const stop = () => {
      stepRef.current = STILL;
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    };
    const advance = () => {
      const { cursor, bounds } = latestRef.current;
      const from = cursor.focusedCell;
      if (!from || !cursor.isDragging()) {
        stop();
        return;
      }
      const to = {
        row: clamp(from.row + stepRef.current.rows, bounds.rowCount - 1),
        col: clamp(from.col + stepRef.current.cols, bounds.colCount - 1),
      };
      if (to.row !== from.row || to.col !== from.col) {
        cursor.select(to, true, true);
      }
    };
    const onMouseMove = (e: MouseEvent) => {
      const { scrollRef, headerHeight, indexWidth, cursor } = latestRef.current;
      const element = scrollRef.current;
      // ウィンドウの外でボタンを離した場合は mouseup が届かないので、押しているかも確かめる
      if (!element || !cursor.isDragging() || (e.buttons & 1) === 0) {
        stop();
        return;
      }
      const { left, top } = element.getBoundingClientRect();
      const view = {
        left,
        top,
        right: left + element.clientWidth,
        bottom: top + element.clientHeight,
      };
      const step = dragScrollStep({ x: e.clientX, y: e.clientY }, view, {
        height: headerHeight,
        indexWidth,
      });
      if (step.rows === 0 && step.cols === 0) {
        stop();
        return;
      }
      stepRef.current = step;
      timer ??= setInterval(advance, INTERVAL_MS);
    };
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", stop);
    return () => {
      stop();
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", stop);
    };
  }, []);

  return (cell: CellPosition): CellPosition => {
    const from = latestRef.current.cursor.focusedCell;
    return {
      row: stepRef.current.rows !== 0 && from ? from.row : cell.row,
      col: stepRef.current.cols !== 0 && from ? from.col : cell.col,
    };
  };
}
