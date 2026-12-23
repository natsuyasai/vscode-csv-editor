import { useCallback, useEffect, useRef } from "react";
import { dragScrollStep, type DragScrollStep } from "@/large/LargeTable/dragScroll";
import type { GridSize } from "@/utilities/gridNavigation";
import type { CellPosition } from "@/utilities/gridSelection";

/** 自動で範囲を広げる間隔（ms） */
const INTERVAL_MS = 50;
const STILL: DragScrollStep = { rows: 0, cols: 0 };
const clamp = (value: number, length: number) => Math.min(length - 1, Math.max(0, value));

interface UseDragSelectionScrollOptions {
  containerRef: React.RefObject<HTMLDivElement | null>;
  headerRef: React.RefObject<HTMLTableSectionElement | null>;
  /** 左側に固定される行番号列の幅 */
  stickyWidth: number;
  isDragging: boolean;
  /** ドラッグで動かしている側の角 */
  focus: CellPosition | null;
  size: GridSize;
  extendDrag: (row: number, col: number) => void;
  revealCell: (cell: CellPosition) => void;
}

/**
 * 範囲をドラッグで選択しているときに表の端や外へマウスを動かしたら、選択を広げながらスクロールする。
 * 進む向きと速さは大容量モードと同じ規則(dragScrollStep)を使う。
 * 戻り値は、自動で広げている向きについてマウスの下のセルを無視するための関数
 */
export const useDragSelectionScroll = (options: UseDragSelectionScrollOptions) => {
  // タイマーとイベントのリスナーから、最新の描画の状態を参照する
  const latestRef = useRef(options);
  useEffect(() => {
    latestRef.current = options;
  });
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
      const { isDragging, focus, size, extendDrag, revealCell } = latestRef.current;
      if (!isDragging || focus === null) {
        stop();
        return;
      }
      const to = {
        row: clamp(focus.row + stepRef.current.rows, size.rowCount),
        col: clamp(focus.col + stepRef.current.cols, size.columnCount),
      };
      if (to.row !== focus.row || to.col !== focus.col) {
        extendDrag(to.row, to.col);
        revealCell(to);
      }
    };
    const handleMouseMove = (e: MouseEvent) => {
      const { containerRef, headerRef, stickyWidth, isDragging } = latestRef.current;
      const container = containerRef.current;
      // ウィンドウの外でボタンを離した場合は mouseup が届かないので、押しているかも確かめる
      if (!container || !isDragging || (e.buttons & 1) === 0) {
        stop();
        return;
      }
      const { left, top } = container.getBoundingClientRect();
      const step = dragScrollStep(
        { x: e.clientX, y: e.clientY },
        {
          left,
          top,
          right: left + container.clientWidth,
          bottom: top + container.clientHeight,
        },
        { height: headerRef.current?.offsetHeight ?? 0, indexWidth: stickyWidth }
      );
      if (step.rows === 0 && step.cols === 0) {
        stop();
        return;
      }
      stepRef.current = step;
      timer ??= setInterval(advance, INTERVAL_MS);
    };
    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", stop);
    return () => {
      stop();
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", stop);
    };
  }, []);

  return useCallback((cell: CellPosition): CellPosition => {
    const { focus } = latestRef.current;
    return {
      row: stepRef.current.rows !== 0 && focus ? focus.row : cell.row,
      col: stepRef.current.cols !== 0 && focus ? focus.col : cell.col,
    };
  }, []);
};
