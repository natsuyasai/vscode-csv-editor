import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import App from "./App";

const meta: Meta<typeof App> = {
  title: "App/StatusBar",
  component: App,
  parameters: {
    layout: "fullscreen",
  },
  decorators: [
    (Story) => (
      <div style={{ width: "700px" }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const SelectionAndFilter: Story = {
  name: "範囲を選択すると集計を出し、フィルター中は件数を出す",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    window.postMessage(
      { type: "update", payload: "name,price\napple,100\nbanana,250\ncherry,30", epoch: 0 },
      "*"
    );
    await waitFor(() => expect(canvas.getByText("apple")).toBeVisible());
    const bar = canvas.getByRole("group", { name: "ステータスバー" });
    await expect(bar).toHaveTextContent("3 行 × 2 列");
    // 表の下に置き、表と重ならない
    const scroller = canvasElement.querySelector("table")!.parentElement!;
    await expect(bar.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      scroller.getBoundingClientRect().bottom - 0.5
    );
    // 画面の下端からはみ出さない
    await expect(bar.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight + 0.5);

    await fireEvent.mouseDown(canvas.getByText("100"));
    await fireEvent.mouseUp(canvas.getByText("100"));
    await fireEvent.mouseDown(canvas.getByText("250"), { shiftKey: true });
    await waitFor(() => expect(bar).toHaveTextContent("合計: 350"));
    await expect(bar).toHaveTextContent("平均: 175");

    await userEvent.click(canvas.getByLabelText("toggle filters"));
    await userEvent.type(canvas.getAllByPlaceholderText("フィルター...")[0], "an");
    await waitFor(() => expect(bar).toHaveTextContent("1 / 3 行 × 2 列"));
  },
};
