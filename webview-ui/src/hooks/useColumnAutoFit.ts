import { useCallback } from "react";
import { fitColumnWidth, measureContentWidth } from "@/utilities/autoColumnWidth";

/** 列見出しの中で、列名の右に並ぶソートボタンと間隔の分 */
const HEADER_SPACING = 8;

const measureHeaderWidth = (th: HTMLElement) => {
  const name = th.querySelector<HTMLElement>('[role="button"]');
  const style = getComputedStyle(th);
  const sortButton = th.querySelector<HTMLElement>("button[aria-label$='をソート']");
  return (
    (name ? measureContentWidth(name) : 0) +
    (sortButton?.getBoundingClientRect().width ?? 0) +
    HEADER_SPACING +
    (parseFloat(style.paddingLeft) || 0) +
    (parseFloat(style.paddingRight) || 0)
  );
};

/** 描画している行と列名の内容に合わせて列幅を決める（ユーザーが変更した幅として扱う） */
export const useColumnAutoFit = (
  containerRef: React.RefObject<HTMLDivElement | null>,
  setColumnWidth: (columnIndex: number, width: number) => void
) =>
  useCallback(
    (columnIndex: number) => {
      const container = containerRef.current;
      if (!container) return;
      const widths = Array.from(
        container.querySelectorAll<HTMLElement>(
          `tbody td[data-col-index="${columnIndex}"] > [role="button"]`
        ),
        measureContentWidth
      );
      const header = container.querySelector<HTMLElement>(
        `thead th[data-col-index="${columnIndex}"]`
      );
      if (header) {
        widths.push(measureHeaderWidth(header));
      }
      setColumnWidth(columnIndex, fitColumnWidth(widths));
    },
    [containerRef, setColumnWidth]
  );
