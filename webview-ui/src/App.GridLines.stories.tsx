import type { Meta, StoryObj } from "@storybook/react-vite";
import { CSSProperties } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import App from "./App";

const darkTheme = {
  "--vscode-editor-background": "rgb(30, 30, 30)",
  "--vscode-panel-border": "rgb(1, 2, 3)",
  "--vscode-list-activeSelectionBackground": "rgba(0, 120, 212, 0.4)",
  "backgroundColor": "rgb(30, 30, 30)",
  "color": "#ccc",
} as CSSProperties;

const meta: Meta<typeof App> = {
  title: "App/GridLines",
  component: App,
  parameters: {
    layout: "fullscreen",
  },
  decorators: [
    (Story) => (
      <div data-theme="dark" style={{ ...darkTheme, height: "400px", width: "500px" }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

/** 画面より横にも縦にも大きいCSV（8列・50行） */
const largeCsv = [
  Array.from({ length: 8 }, (_, c) => `col-${c}`).join(","),
  ...Array.from({ length: 50 }, (_, r) =>
    Array.from({ length: 8 }, (_, c) => `r${r}c${c}`).join(",")
  ),
].join("\n");

const load = async (canvasElement: HTMLElement) => {
  window.postMessage({ type: "update", payload: largeCsv, epoch: 0 }, "*");
  await waitFor(() =>
    expect(within(canvasElement).getAllByRole("gridcell").length).toBeGreaterThan(0)
  );
  await userEvent.click(within(canvasElement).getByLabelText("toggle filters"));
};

const scrollerOf = (canvasElement: HTMLElement) =>
  canvasElement.querySelector("table")!.parentElement!;

/** ヘッダー行・フィルター行・表示中のデータ行の、左端のセル（行番号列） */
const indexCells = (canvasElement: HTMLElement) => {
  const scroller = scrollerOf(canvasElement).getBoundingClientRect();
  const headerBottom = canvasElement.querySelector("thead")!.getBoundingClientRect().bottom;
  const headerCells = [...canvasElement.querySelectorAll("thead tr > :first-child")];
  const bodyCells = [...canvasElement.querySelectorAll("tbody tr > :first-child")].filter((cell) => {
    const rect = cell.getBoundingClientRect();
    return rect.top >= headerBottom && rect.bottom <= scroller.bottom - 20;
  });
  return [...headerCells, ...bodyCells];
};

/** 不透明な下地が敷かれていること */
const expectOpaque = (cell: Element) =>
  expect(getComputedStyle(cell).backgroundImage).toContain("rgb(30, 30, 30)");

export const VerticalLines: Story = {
  name: "ヘッダー・フィルター・データのすべての列に縦罫線がある",
  play: async ({ canvasElement }) => {
    await load(canvasElement);
    const cells = canvasElement.querySelectorAll("thead th, tbody tr:first-child td");
    await expect(cells).toHaveLength(3 * 9);
    for (const cell of cells) {
      const style = getComputedStyle(cell);
      await expect(style.borderRightWidth).toBe("1px");
      await expect(style.borderRightStyle).toBe("solid");
      await expect(style.borderRightColor).toBe("rgb(1, 2, 3)");
    }
  },
};

export const StickyRowIndex: Story = {
  name: "横と縦にスクロールしても行番号列は左に固定される",
  play: async ({ canvasElement }) => {
    await load(canvasElement);
    const scroller = scrollerOf(canvasElement);
    scroller.scrollLeft = 400;
    scroller.scrollTop = 200;

    await waitFor(async () => {
      await expect(scroller.scrollLeft).toBe(400);
      const left = scroller.getBoundingClientRect().left;
      const cells = indexCells(canvasElement);
      await expect(cells.length).toBeGreaterThan(3);
      for (const cell of cells) {
        const rect = cell.getBoundingClientRect();
        await expect(Math.abs(rect.left - left)).toBeLessThan(1);
        // 下を通る列より手前に描かれ、背景が透けない
        const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + 4);
        await expect(cell.contains(top)).toBe(true);
        await expectOpaque(cell);
      }
    });
    // ヘッダー左上の角は上にも固定される
    const corner = canvasElement.querySelector("thead tr > :first-child")!;
    await expect(
      Math.abs(corner.getBoundingClientRect().top - scroller.getBoundingClientRect().top)
    ).toBeLessThan(1);
  },
};

export const SelectedRow: Story = {
  name: "行を選択しても行番号列は透けない",
  play: async ({ canvasElement }) => {
    await load(canvasElement);
    const indexCell = canvasElement.querySelector<HTMLElement>("tbody tr > :first-child")!;
    await userEvent.click(within(indexCell).getByText("1"));
    await waitFor(async () => {
      await expectOpaque(indexCell);
      // 選択の色は固定列の内側に塗る
      await expect(getComputedStyle(indexCell.querySelector("[role=button]")!).backgroundColor).toBe(
        "rgba(0, 120, 212, 0.4)"
      );
    });
    // 同じ行の他の列は選択の色になる
    await expect(getComputedStyle(indexCell.nextElementSibling!).backgroundColor).toBe(
      "rgba(0, 120, 212, 0.4)"
    );
  },
};

export const FocusNotHidden: Story = {
  name: "フォーカスしたセルは固定した行番号列の下に隠れない",
  play: async ({ canvasElement }) => {
    await load(canvasElement);
    const scroller = scrollerOf(canvasElement);
    const cell = canvasElement.querySelector<HTMLElement>('tbody tr td[data-col-index="1"]')!;
    const indexCell = canvasElement.querySelector("tbody tr > :first-child")!;
    // 2列目が行番号列の下に完全に入る位置
    scroller.scrollLeft = 2 * 150;
    await waitFor(() => expect(scroller.scrollLeft).toBe(300));

    cell.querySelector<HTMLElement>("[role=button]")!.focus();

    await waitFor(() =>
      expect(cell.getBoundingClientRect().left).toBeGreaterThanOrEqual(
        indexCell.getBoundingClientRect().right - 1
      )
    );
  },
};
