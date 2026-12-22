interface Position {
  top: number;
  left: number;
}

interface Size {
  width: number;
  height: number;
}

/** 画面の端との余白(px) */
const VIEWPORT_MARGIN = 4;

/**
 * メニューが画面内に収まる位置を返す。
 * 下端を超える場合はクリック位置の上側に開き、右端を超える場合は左へずらす
 */
export function fitMenuPosition(anchor: Position, menu: Size, viewport: Size): Position {
  const maxTop = viewport.height - menu.height - VIEWPORT_MARGIN;
  const maxLeft = viewport.width - menu.width - VIEWPORT_MARGIN;
  const flippedTop = anchor.top - menu.height;
  const fallbackTop = flippedTop >= VIEWPORT_MARGIN ? Math.min(flippedTop, maxTop) : maxTop;
  const top = anchor.top <= maxTop ? anchor.top : fallbackTop;
  return {
    top: Math.max(top, VIEWPORT_MARGIN),
    left: Math.max(Math.min(anchor.left, maxLeft), VIEWPORT_MARGIN),
  };
}
