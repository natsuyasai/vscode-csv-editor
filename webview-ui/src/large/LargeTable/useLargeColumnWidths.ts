import { useEffect, useRef, useState } from "react";
import { clampColumnWidth } from "./columnWidth";

/**
 * 大容量モードの表の列幅。列は増減・並び替えができないので、列の位置で持つ。
 * 表を開いている間は、編集・ソート・フィルタをしても保つ
 */
export function useLargeColumnWidths(colCount: number, defaultWidth: number) {
  const [widths, setWidths] = useState<ReadonlyMap<number, number>>(() => new Map());
  /** ドラッグ中のリスナーを外す（ドラッグしていなければ null） */
  const stopResizeRef = useRef<(() => void) | null>(null);

  useEffect(() => () => stopResizeRef.current?.(), []);

  const widthOf = (col: number) => widths.get(col) ?? defaultWidth;
  const setWidth = (col: number, width: number) =>
    setWidths((current) => new Map(current).set(col, clampColumnWidth(width)));

  /** 列の左端（leading は行番号列の幅） */
  const columnStart = (col: number, leading: number) => {
    let start = leading;
    for (let i = 0; i < col; i++) {
      start += widthOf(i);
    }
    return start;
  };

  /** 列の右端のドラッグを始める。マウスを離すと終わる */
  const startResize = (col: number, startX: number) => {
    stopResizeRef.current?.();
    const startWidth = widthOf(col);
    const move = (e: MouseEvent) => setWidth(col, startWidth + e.clientX - startX);
    const stop = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", stop);
      stopResizeRef.current = null;
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", stop);
    stopResizeRef.current = stop;
  };

  return {
    widthOf,
    setWidth,
    columnStart,
    totalWidth: columnStart(colCount, 0),
    startResize,
  };
}
