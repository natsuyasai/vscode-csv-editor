import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { TextInputDialog } from "./TextInputDialog";

const meta: Meta<typeof TextInputDialog> = {
  title: "components/common/TextInputDialog",
  component: TextInputDialog,
  parameters: {
    layout: "fullscreen",
  },
  args: {
    title: "選択中のセルを一括編集",
    label: "設定する値",
    onApply: fn(),
    onCancel: fn(),
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

const themeDecorator = (theme: "light" | "dark"): Meta<typeof TextInputDialog>["decorators"] =>
  function ThemeDecorator(StoryComponent) {
    return (
      <div
        data-theme={theme}
        style={{ height: "100vh", backgroundColor: theme === "dark" ? "#1e1e1e" : "#ffffff" }}
      >
        <StoryComponent />
      </div>
    );
  };

export const Light: Story = {
  name: "ライトテーマ: 入力してEnterで適用する",
  decorators: themeDecorator("light"),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("textbox", { name: "設定する値" });
    await expect(input).toHaveFocus();

    await userEvent.type(input, "abc{Enter}");

    await expect(args.onApply).toHaveBeenCalledWith("abc");
  },
};

export const Dark: Story = {
  name: "ダークテーマ: Escapeでキャンセルする",
  decorators: themeDecorator("dark"),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("dialog", { name: "選択中のセルを一括編集" })).toBeVisible();

    await userEvent.keyboard("{Escape}");

    await expect(args.onCancel).toHaveBeenCalled();
    await expect(args.onApply).not.toHaveBeenCalled();
  },
};

export const FocusTrap: Story = {
  name: "Tabのフォーカスはダイアログの中で一周する",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("textbox", { name: "設定する値" });

    await userEvent.tab();
    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "キャンセル" })).toHaveFocus();
    await userEvent.tab();
    await expect(input).toHaveFocus();
    await userEvent.tab({ shift: true });
    await expect(canvas.getByRole("button", { name: "キャンセル" })).toHaveFocus();
  },
};
