/** 自動で決める列幅の下限と上限。上限より長い内容は、セル内で折り返して表示する */
const MIN_AUTO_WIDTH = 50;
const MAX_AUTO_WIDTH = 600;
/** 端数の丸めで折り返さないための余裕 */
const EXTRA_WIDTH = 2;

/** 列の内容の幅の一覧から、列幅を決める */
export const fitColumnWidth = (contentWidths: readonly number[]): number => {
  const widest = contentWidths.reduce((max, width) => Math.max(max, width), 0);
  return Math.min(MAX_AUTO_WIDTH, Math.max(MIN_AUTO_WIDTH, Math.ceil(widest + EXTRA_WIDTH)));
};

const pixels = (value: string) => parseFloat(value) || 0;

/** 要素の文字を折り返さずに表示するのに必要な幅（要素の余白と枠を含む） */
export const measureContentWidth = (element: HTMLElement): number => {
  const style = getComputedStyle(element);
  const ruler = document.createElement("span");
  ruler.textContent = element.textContent;
  Object.assign(ruler.style, {
    position: "absolute",
    visibility: "hidden",
    // セル内の改行は保ち、それ以外では折り返さない
    whiteSpace: "pre",
    font: style.font,
    letterSpacing: style.letterSpacing,
  });
  document.body.appendChild(ruler);
  const textWidth = ruler.getBoundingClientRect().width;
  ruler.remove();
  return (
    textWidth +
    pixels(style.paddingLeft) +
    pixels(style.paddingRight) +
    pixels(style.borderLeftWidth) +
    pixels(style.borderRightWidth)
  );
};
