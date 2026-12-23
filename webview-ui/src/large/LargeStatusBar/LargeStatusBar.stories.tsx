import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { LargeStatusBar } from "./LargeStatusBar";

const meta: Meta<typeof LargeStatusBar> = {
  title: "Large/LargeStatusBar",
  component: LargeStatusBar,
  args: { rowCount: 5_000_000, columnCount: 12, viewApplied: false, selectedCellCount: 0 },
};

export default meta;
type Story = StoryObj<typeof LargeStatusBar>;

export const RowsAndColumns: Story = {
  name: "行数と列数（ライト）",
  decorators: [
    (Story) => (
      <div data-theme="light">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const bar = within(canvasElement).getByRole("group", { name: "ステータスバー" });
    await expect(bar).toHaveTextContent("5000000 行 × 12 列");
  },
};

export const FilteredAndSelected: Story = {
  name: "絞り込み中にセルを選択（ダーク）",
  args: { rowCount: 1234, viewApplied: true, selectedCellCount: 36 },
  decorators: [
    (Story) => (
      <div data-theme="dark" style={{ backgroundColor: "#1e1e1e" }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const bar = within(canvasElement).getByRole("group", { name: "ステータスバー" });
    await expect(bar).toHaveTextContent("表示 1234 行 × 12 列");
    await expect(bar).toHaveTextContent("選択: 36 セル");
  },
};
