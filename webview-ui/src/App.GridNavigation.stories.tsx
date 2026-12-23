import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import App from "./App";

/** 仮想スクロール・固定列・文字の幅の計測が関わる操作を、実ブラウザで確かめる */
const meta: Meta<typeof App> = {
  title: "App/GridNavigation",
  component: App,
  parameters: {
    layout: "fullscreen",
  },
  decorators: [
    (Story) => (
      <div style={{ height: "400px", width: "600px" }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

const COLUMNS = 8;
const ROWS = 200;

/** "r行c列" の値を持つ横にも縦にも長い表を表示する */
const loadTable = async (canvasElement: HTMLElement) => {
  const header = Array.from({ length: COLUMNS }, (_, c) => `col${c + 1}`).join(",");
  const rows = Array.from({ length: ROWS }, (_, r) =>
    Array.from({ length: COLUMNS }, (_, c) => `r${r + 1}c${c + 1}`).join(",")
  );
  window.postMessage({ type: "update", payload: [header, ...rows].join("\n"), epoch: 0 }, "*");
  await waitFor(() => expect(within(canvasElement).getByText("r1c1")).toBeVisible());
};

const cellByText = (canvasElement: HTMLElement, text: string) =>
  within(canvasElement).getByRole("button", { name: text });

const containerOf = (canvasElement: HTMLElement) =>
  canvasElement.querySelector("tbody")!.closest("table")!.parentElement!;

/** セルが固定列より右で、表示領域の中に見えているか */
const expectVisibleCell = async (canvasElement: HTMLElement, text: string) => {
  await waitFor(async () => {
    const container = containerOf(canvasElement).getBoundingClientRect();
    const rowIndex = canvasElement.querySelector('tbody td[data-col-index="-1"]')!;
    const header = canvasElement.querySelector("thead")!.getBoundingClientRect();
    const cell = cellByText(canvasElement, text).getBoundingClientRect();
    await expect(cell.left).toBeGreaterThanOrEqual(rowIndex.getBoundingClientRect().right - 1);
    await expect(cell.right).toBeLessThanOrEqual(container.right + 1);
    await expect(cell.top).toBeGreaterThanOrEqual(header.bottom - 1);
    await expect(cell.bottom).toBeLessThanOrEqual(container.bottom + 1);
  });
};

export const RevealFocusedCell: Story = {
  name: "移動先のセルは固定した見出しと行番号列に隠れない",
  play: async ({ canvasElement }) => {
    await loadTable(canvasElement);
    await userEvent.click(cellByText(canvasElement, "r1c1"));

    await userEvent.keyboard("{Control>}{End}{/Control}");
    await expectVisibleCell(canvasElement, `r${ROWS}c${COLUMNS}`);
    await userEvent.keyboard("{Home}");
    await expectVisibleCell(canvasElement, `r${ROWS}c1`);
    await userEvent.keyboard("{Control>}{Home}{/Control}");
    await expectVisibleCell(canvasElement, "r1c1");
    await userEvent.keyboard("{PageDown}{PageDown}");
    const active = document.activeElement as HTMLElement;
    await expectVisibleCell(canvasElement, active.textContent!);
  },
};

export const EditAnchorAfterExtending: Story = {
  name: "画面外まで範囲を広げた後に入力すると始点のセルを編集する",
  play: async ({ canvasElement }) => {
    await loadTable(canvasElement);
    await userEvent.click(cellByText(canvasElement, "r2c2"));

    await userEvent.keyboard("{Control>}{Shift>}{ArrowDown}{/Shift}{/Control}");
    await expectVisibleCell(canvasElement, `r${ROWS}c2`);
    await userEvent.keyboard("z");

    const textarea = await waitFor(() => within(canvasElement).getByRole("textbox"));
    await expect(textarea).toHaveValue("z");
    await expect(textarea.closest("tr")).toHaveAttribute("data-view-row-index", "1");
  },
};

export const DragToScroll: Story = {
  name: "ドラッグで表の下へ出すと自動でスクロールして選択を広げる",
  play: async ({ canvasElement }) => {
    await loadTable(canvasElement);
    const container = containerOf(canvasElement);
    const rect = container.getBoundingClientRect();

    await fireEvent.mouseDown(cellByText(canvasElement, "r1c1"), { button: 0, buttons: 1 });
    await fireEvent.mouseMove(document, {
      clientX: rect.left + 100,
      clientY: rect.bottom + 100,
      buttons: 1,
    });
    await waitFor(() => expect(container.scrollTop).toBeGreaterThan(400), { timeout: 3000 });
    await fireEvent.mouseUp(document);

    const status = within(canvasElement).getByRole("group", { name: "ステータスバー" });
    await expect(status).toHaveTextContent(/選択: \d{2,} セル/);
  },
};

export const AutoFitColumn: Story = {
  name: "列見出しの右端のダブルクリックで内容に合わせた幅になる",
  play: async ({ canvasElement }) => {
    window.postMessage(
      {
        type: "update",
        payload: `id,note\n1,${"とても長いメモ".repeat(4)}\n2,短い`,
        epoch: 0,
      },
      "*"
    );
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByText("短い")).toBeVisible());
    const headers = () => canvasElement.querySelectorAll<HTMLElement>("thead th[data-col-index]");

    for (const th of headers()) {
      await userEvent.dblClick(within(th).getByRole("button", { name: "列の幅を調整" }));
    }

    const [idHeader, noteHeader] = headers();
    await waitFor(() => expect(noteHeader.getBoundingClientRect().width).toBeGreaterThan(200));
    await expect(idHeader.getBoundingClientRect().width).toBeLessThan(150);
    // 幅を広げた後は、長い値が折り返さずに収まる
    const note = canvas.getByRole("button", { name: /とても長いメモ/ });
    const range = document.createRange();
    range.selectNodeContents(note.firstChild!);
    await expect(range.getClientRects()).toHaveLength(1);
  },
};
