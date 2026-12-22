import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { setInitData, waitReadyForGrid } from "@/test-utils/appStoryUtils";
import App from "./App";

const meta: Meta<typeof App> = {
  title: "App/Sorting",
  component: App,
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component: "VSCode CSV Editor のソート機能",
      },
    },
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

export const SortingFunctionality: Story = {
  name: "ソート機能",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    setInitData();
    await waitReadyForGrid(canvasElement);

    const nameHeader = await canvas.findByRole("columnheader", { name: /Name/ });
    const draggableButton = nameHeader.querySelector<HTMLElement>('[role="button"]')!;
    const sortButton = canvas.getByRole("button", { name: "列「Name」をソート" });

    // 仕様変更: 列見出しを続けてクリックしても列を選択するだけで、ソートしない
    await userEvent.click(draggableButton);
    await userEvent.click(draggableButton);
    await new Promise((resolve) => setTimeout(resolve, 600));
    await expect(sortButton).toHaveTextContent("↕");

    // ソートボタンで 昇順 → 降順 → 解除
    await userEvent.click(sortButton);
    await expect(sortButton).toHaveTextContent("🔼");
    await userEvent.click(sortButton);
    await expect(sortButton).toHaveTextContent("🔽");
    await userEvent.click(sortButton);
    await expect(sortButton).toHaveTextContent("↕");

    // データが表示されることを確認（ソート後も表示は継続）
    await expect(canvas.getByRole("gridcell", { name: "Alice" })).toBeInTheDocument();
    await expect(canvas.getByRole("gridcell", { name: "Bob" })).toBeInTheDocument();
  },
};
