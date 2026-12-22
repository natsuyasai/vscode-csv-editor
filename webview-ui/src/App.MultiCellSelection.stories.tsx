import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { setInitData, waitReadyForGrid } from "@/test-utils/appStoryUtils";
import App from "./App";

const meta: Meta<typeof App> = {
  title: "App/MultiCellSelection",
  component: App,
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component: "EditableTableの複数セル選択機能のテスト",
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

export const MultipleSelection: Story = {
  name: "複数セル選択",
  play: async ({ canvasElement }) => {
    setInitData();

    // テーブルが表示されるまで待つ
    await new Promise((resolve) => setTimeout(resolve, 1000));

    // 複数セル選択のボタンが表示されることを確認
    // vscode-button要素を検索
    const vscodeButtons = canvasElement.querySelectorAll("vscode-button");
    const buttonTexts = Array.from(vscodeButtons).map((btn) => btn.textContent?.trim());

    const hasBulkEditButton = buttonTexts.some((text) => text?.includes("一括編集"));
    await expect(hasBulkEditButton).toBeTruthy();
  },
};

export const CopyPasteButtons: Story = {
  name: "コピー&ペーストボタン",
  play: async ({ canvasElement }) => {
    setInitData();

    // テーブルが表示されるまで待つ
    await new Promise((resolve) => setTimeout(resolve, 1000));

    // コピーとペーストのボタンが表示されることを確認
    // vscode-button要素を検索
    const vscodeButtons = canvasElement.querySelectorAll("vscode-button");
    const buttonTexts = Array.from(vscodeButtons).map((btn) => btn.textContent?.trim());

    const hasCopyButton = buttonTexts.some((text) => text?.includes("コピー"));
    const hasPasteButton = buttonTexts.some((text) => text?.includes("ペースト"));

    await expect(hasCopyButton).toBeTruthy();
    await expect(hasPasteButton).toBeTruthy();
  },
};

export const BulkEditDialog: Story = {
  name: "一括編集ダイアログで選択中のセルをまとめて書き換える",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    setInitData();
    await waitReadyForGrid(canvasElement);

    const alice = await canvas.findByRole("button", { name: "Alice" });
    const bob = canvas.getByRole("button", { name: "Bob" });
    await userEvent.pointer([
      { keys: "[MouseLeft>]", target: alice },
      { target: bob },
      { keys: "[/MouseLeft]", target: bob },
    ]);
    await userEvent.click(canvasElement.querySelector('vscode-button[aria-label="bulk edit"]')!);

    const input = canvas.getByRole("textbox", { name: "設定する値" });
    await expect(input).toHaveFocus();
    await userEvent.type(input, "Carol{Enter}");

    await waitFor(() => expect(canvas.getAllByRole("button", { name: "Carol" })).toHaveLength(2));
    await expect(canvas.queryByRole("dialog")).not.toBeInTheDocument();
    // フォーカスは選択を始めたセルに戻る
    await expect(canvas.getAllByRole("button", { name: "Carol" })[0]).toHaveFocus();
  },
};
