import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import App from "./App";

const meta: Meta<typeof App> = {
  title: "App/EmptyFile",
  component: App,
  parameters: {
    layout: "fullscreen",
  },
  decorators: [
    (Story) => (
      <div style={{ height: "100vh", width: "100vw" }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const CreateTableAndUndo: Story = {
  name: "空のファイルに表を作成し、1回の元に戻すで取り消す",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    window.postMessage({ type: "update", payload: "", epoch: 0 }, "*");

    await waitFor(() => expect(canvas.getByText("このファイルは空です")).toBeVisible());
    await userEvent.click(canvas.getByText("表を作成"));

    // ヘッダー行 + データ2行 × (行番号 + 3列)
    await waitFor(() => expect(canvas.getAllByRole("gridcell")).toHaveLength(2 * 4));
    await expect(canvas.queryByText("このファイルは空です")).not.toBeInTheDocument();

    await userEvent.click(canvas.getByLabelText("undo"));
    await waitFor(() => expect(canvas.getByText("このファイルは空です")).toBeVisible());
    await expect(canvas.queryAllByRole("gridcell")).toHaveLength(0);
  },
};
