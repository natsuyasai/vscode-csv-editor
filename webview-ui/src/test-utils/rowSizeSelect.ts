import { Canvas } from "storybook/internal/types";
import { expect, userEvent } from "storybook/test";
import { RowSizeType } from "@/types";

/** 行の高さの選択肢の表示名 */
const ROW_SIZE_LABELS: Record<RowSizeType, string> = {
  "small": "小",
  "normal": "標準",
  "large": "大",
  "extra large": "特大",
};

export async function setRowSize(canvas: Canvas, rowSize: RowSizeType) {
  const listbox = canvas.getByLabelText("Row size");
  const listItem = listbox.shadowRoot?.querySelector("div[class*='select-face']");
  await expect(listItem).toBeVisible();
  await userEvent.click(listItem!);
  const dropdown = listbox.shadowRoot?.querySelector("div[class*='dropdown']");
  await expect(dropdown).toBeVisible();
  const option = dropdown!.querySelector("ul[class*='options']");
  const item = [...(option?.querySelectorAll("li") ?? [])].filter(
    (li) => li.textContent?.trim() === ROW_SIZE_LABELS[rowSize]
  )[0];
  await userEvent.click(item);
}
