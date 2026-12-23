import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { StatusBar } from "./StatusBar";

const meta: Meta<typeof StatusBar> = {
  title: "components/status-bar/StatusBar",
  component: StatusBar,
  args: {
    rows: [
      { col0: "apple", col1: "100" },
      { col0: "banana", col1: "250" },
    ],
    totalRowCount: 5,
    columnCount: 2,
    isFiltering: true,
    selection: { startRow: 0, endRow: 1, startCol: 1, endCol: 1 },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Light: Story = {
  name: "選択とフィルター中（ライトテーマ）",
  decorators: [
    (Story) => (
      <div data-theme="light">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas }) => {
    const bar = canvas.getByRole("group", { name: "ステータスバー" });
    await expect(bar).toHaveTextContent("2 / 5 行 × 2 列");
    await expect(bar).toHaveTextContent("合計: 350");
  },
};

export const Dark: Story = {
  name: "行数と列数だけ（ダークテーマ）",
  args: { isFiltering: false, selection: null },
  decorators: [
    (Story) => (
      <div data-theme="dark" style={{ backgroundColor: "#1e1e1e" }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("group", { name: "ステータスバー" })).toHaveTextContent(
      "5 行 × 2 列"
    );
  },
};
