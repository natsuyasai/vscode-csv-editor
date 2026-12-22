import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent } from "storybook/test";
import { TableNotice } from "./TableNotice";

const meta: Meta<typeof TableNotice> = {
  title: "components/editable-table/TableNotice",
  component: TableNotice,
  args: {
    message: "このファイルは空です",
    actionLabel: "表を作成",
    onAction: fn(),
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Light: Story = {
  name: "空ファイル（ライトテーマ）",
  decorators: [
    (Story) => (
      <div data-theme="light">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByText("表を作成"));
    await expect(args.onAction).toHaveBeenCalled();
  },
};

export const Dark: Story = {
  name: "データ行なし（ダークテーマ）",
  args: { message: "データ行がありません", actionLabel: undefined },
  decorators: [
    (Story) => (
      <div data-theme="dark" style={{ backgroundColor: "#1e1e1e" }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("データ行がありません");
  },
};
