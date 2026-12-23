import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import App from "./App";

const DEFAULT_WIDTH = 150;
const INDEX_WIDTH = 40;

const meta: Meta<typeof App> = {
  title: "App/ColumnWidth",
  component: App,
  parameters: {
    layout: "fullscreen",
  },
  decorators: [
    (Story) => (
      <div data-testid="frame" style={{ height: "600px", width: "1100px", overflow: "hidden" }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

/** ヘッダー行と rowCount 件のデータ行を持つ3列のCSV */
const csvOf = (rowCount: number) =>
  ["name,age,city", ...Array.from({ length: rowCount }, (_, i) => `n${i},${i},c${i}`)].join("\n");

const load = async (canvasElement: HTMLElement, rowCount: number) => {
  window.postMessage({ type: "update", payload: csvOf(rowCount), epoch: 0 }, "*");
  await waitFor(() =>
    expect(within(canvasElement).getAllByRole("gridcell").length).toBeGreaterThan(0)
  );
};

const cellsOf = (row: Element) => [...row.children].map((cell) => cell.getBoundingClientRect());

const headerCells = (canvasElement: HTMLElement) =>
  cellsOf(canvasElement.querySelector("thead tr")!);

const widths = (canvasElement: HTMLElement) => headerCells(canvasElement).map((r) => r.width);

/** ヘッダー・フィルター・データの各行で、列の境界が一致することを確かめる */
const expectAlignedColumns = async (canvasElement: HTMLElement) => {
  const header = headerCells(canvasElement);
  const otherRows = [...canvasElement.querySelectorAll("thead tr, tbody tr")].slice(1, 6);
  for (const row of otherRows) {
    const cells = cellsOf(row);
    await expect(cells).toHaveLength(header.length);
    for (const [index, cell] of cells.entries()) {
      await expect(Math.abs(cell.left - header[index].left)).toBeLessThan(0.5);
      await expect(Math.abs(cell.right - header[index].right)).toBeLessThan(0.5);
    }
  }
};

const expectWidths = (canvasElement: HTMLElement, expected: number[]) =>
  waitFor(async () => {
    const actual = widths(canvasElement);
    await expect(actual).toHaveLength(expected.length);
    for (const [index, width] of actual.entries()) {
      await expect(Math.abs(width - expected[index])).toBeLessThan(0.5);
    }
  });

export const KeepsWidthOnWindowResize: Story = {
  name: "ウィンドウ幅を変えても列の幅は変わらない",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await load(canvasElement, 3);
    await userEvent.click(canvas.getByLabelText("toggle filters"));
    const expected = [INDEX_WIDTH, DEFAULT_WIDTH, DEFAULT_WIDTH, DEFAULT_WIDTH];
    const frame = canvas.getByTestId("frame");

    for (const frameWidth of [1100, 800, 360]) {
      frame.style.width = `${frameWidth}px`;
      await expectWidths(canvasElement, expected);
      await expectAlignedColumns(canvasElement);
    }

    // 列の合計が狭いときは横スクロールし、広いときは右側が空く
    const scroller = canvasElement.querySelector("table")!.parentElement!;
    await expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
    frame.style.width = "1100px";
    await waitFor(() => expect(scroller.scrollWidth).toBe(scroller.clientWidth));
    const table = canvasElement.querySelector("table")!;
    await expect(table.getBoundingClientRect().width).toBe(INDEX_WIDTH + 3 * DEFAULT_WIDTH);
  },
};

export const ResizesOnlyDraggedColumn: Story = {
  name: "ドラッグした列だけが、ドラッグした量だけ広がる",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await load(canvasElement, 3);
    await expectWidths(canvasElement, [INDEX_WIDTH, 150, 150, 150]);

    const handle = canvas.getAllByLabelText("列の幅を調整")[1];
    const startX = handle.getBoundingClientRect().x;
    await fireEvent.mouseDown(handle, { clientX: startX });
    await fireEvent.mouseMove(document, { clientX: startX + 60 });
    await fireEvent.mouseUp(document, { clientX: startX + 60 });

    await expectWidths(canvasElement, [INDEX_WIDTH, 150, 210, 150]);
    await expectAlignedColumns(canvasElement);
  },
};

export const WideRowNumbers: Story = {
  name: "行番号の桁数が多いと行番号列を広げる",
  play: async ({ canvasElement }) => {
    await load(canvasElement, 12345);
    await expectWidths(canvasElement, [56, 150, 150, 150]);
    await expectAlignedColumns(canvasElement);
  },
};
