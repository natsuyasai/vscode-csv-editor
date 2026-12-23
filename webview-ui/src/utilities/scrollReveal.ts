/**
 * セルが見えるようになる横スクロール位置。左側に固定される列(stickyWidth)の裏は見えないものとする。
 * cell.left はスクロール内容の左端からの位置
 */
export const scrollLeftToReveal = (
  view: { scrollLeft: number; clientWidth: number; stickyWidth: number },
  cell: { left: number; width: number }
): number => {
  // 左端が固定列の右に来る位置（これより右へスクロールすると左端が隠れる）
  const alignedToStart = cell.left - view.stickyWidth;
  const alignedToEnd = cell.left + cell.width - view.clientWidth;
  if (view.scrollLeft > alignedToStart) return Math.max(0, alignedToStart);
  if (view.scrollLeft < alignedToEnd) return Math.min(alignedToEnd, alignedToStart);
  return view.scrollLeft;
};
