/**
 * 大容量モードの表の列幅の計算。
 * 自動調整は、描画している行と列名の文字の幅を測って決める（全行は読まない）
 */

/** 列幅の下限 */
export const MIN_COLUMN_WIDTH = 50;
/** 内容に合わせるときの列幅の上限（これより広くするのはドラッグだけ） */
export const MAX_AUTO_COLUMN_WIDTH = 600;
/** セルの左右の余白（LargeTable.module.scss の padding と合わせる） */
const CELL_PADDING = 16;
/** セルの右の罫線の幅（内容の幅から引かれる） */
const CELL_BORDER = 1;
/** 文字の幅の端数で折り返さないための余り */
const ROUNDING = 1;

export const clampColumnWidth = (width: number): number =>
  Math.max(MIN_COLUMN_WIDTH, Math.round(width));

export interface AutoColumnWidthOptions {
  /** セルの文字の最大の幅 */
  contentWidth: number;
  /** 列名の文字の幅 */
  headerWidth: number;
  /** 列名の横に並ぶもの（ソートボタン）の幅 */
  headerExtra: number;
}

export function autoColumnWidth({
  contentWidth,
  headerWidth,
  headerExtra,
}: AutoColumnWidthOptions): number {
  const text = Math.ceil(Math.max(contentWidth, headerWidth + headerExtra));
  return Math.min(
    MAX_AUTO_COLUMN_WIDTH,
    clampColumnWidth(text + CELL_PADDING + CELL_BORDER + ROUNDING)
  );
}

/**
 * 表の文字の書式で、texts の行のうちいちばん長いものの幅を測る。
 * container の中に折り返さない要素を一時的に置いて測る（レイアウトの無い環境では 0）
 */
export function measureTextWidth(
  container: HTMLElement,
  texts: readonly string[],
  bold = false
): number {
  const probe = document.createElement("span");
  probe.style.position = "absolute";
  probe.style.visibility = "hidden";
  probe.style.whiteSpace = "pre";
  probe.style.fontWeight = bold ? "bold" : "normal";
  probe.textContent = texts.join("\n");
  container.appendChild(probe);
  const width = probe.offsetWidth || 0;
  probe.remove();
  return width;
}
