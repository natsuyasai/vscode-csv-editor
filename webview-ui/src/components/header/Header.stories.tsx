import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { fn, userEvent, expect, waitFor, within } from "storybook/test";
import { Header } from "@/components/header/Header";
import { RowSizeType } from "@/types";

const meta = {
  title: "components/header/Header",
  component: Header,
  args: {
    isIgnoreHeaderRow: false,
    isEnabledRedo: true,
    isEnabledUndo: true,
    onSearch: fn(),
    onUndo: fn(),
    onRedo: fn(),
    onUpdateIgnoreHeaderRow: fn(),
    rowSize: "normal",
    onUpdateRowSize: fn(),
    onClickApply: fn(),
    showFilters: false,
    onToggleFilters: fn(),
    onClearFilters: fn(),
    hasActiveFilters: false,
  },
  render: function Render(args) {
    const [rowSize, setRowSize] = useState<RowSizeType>("normal");
    const [showFilters, setShowFilters] = useState(false);
    const [hasActiveFilters, setHasActiveFilters] = useState(false);

    return (
      <Header
        {...args}
        rowSize={rowSize}
        onUpdateRowSize={setRowSize}
        showFilters={showFilters}
        onToggleFilters={() => setShowFilters(!showFilters)}
        hasActiveFilters={hasActiveFilters}
        onClearFilters={() => setHasActiveFilters(false)}
      />
    );
  },
} satisfies Meta<typeof Header>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    isIgnoreHeaderRow: false,
  },
};

export const DisabledUndoRedo: Story = {
  args: {
    isEnabledRedo: false,
    isEnabledUndo: false,
  },
};

export const OpenSlectRow: Story = {
  play: async ({ canvas }) => {
    const listbox = canvas.getByLabelText("Row size");
    const listItem = listbox.shadowRoot?.querySelector("div[class*='select-face']");
    await expect(listItem).toBeVisible();
    await userEvent.click(listItem!);
    const option = listbox.shadowRoot?.querySelector("div[class*='dropdown']");
    await expect(option).toBeVisible();
  },
};

export const WithFilters: Story = {
  args: {
    showFilters: true,
    hasActiveFilters: false,
  },
};

export const WithActiveFilters: Story = {
  args: {
    showFilters: true,
    hasActiveFilters: true,
  },
};

export const FilterToggleInteraction: Story = {
  play: async ({ canvas }) => {
    const filterButton = canvas.getByLabelText("toggle filters");
    await expect(filterButton).toBeVisible();
    await userEvent.click(filterButton);
  },
};

/** すべてのボタンが出る状態 */
const fullToolbarArgs = {
  showFilters: true,
  hasActiveFilters: true,
  onInsertRow: fn(),
  onDeleteRow: fn(),
  isRowSelected: true,
  onInsertColumn: fn(),
  onDeleteColumn: fn(),
  isColumnSelected: true,
  onBulkEdit: fn(),
  onClearSelection: fn(),
  onCopy: fn(),
  onPaste: fn(),
  selectedCellsCount: 1234,
};

const fixedWidthStory = (width: number): Partial<Story> => ({
  args: fullToolbarArgs,
  render: (args) => (
    <div data-testid="toolbar-frame" style={{ width }}>
      <Header {...args} />
    </div>
  ),
});

/** ツールバーの高さが maxHeight 以内で、すべての操作が枠内に見えていることを確かめる */
const expectWrappedWithin = async (canvasElement: HTMLElement, maxHeight: number) => {
  const frame = within(canvasElement).getByTestId("toolbar-frame");
  await waitFor(async () => {
    await expect(within(frame).getByLabelText("save").getBoundingClientRect().width).toBeGreaterThan(
      0
    );
    const frameRect = frame.getBoundingClientRect();
    await expect(frameRect.height).toBeLessThanOrEqual(maxHeight);
    const controls = frame.querySelectorAll("vscode-button, vscode-single-select, vscode-checkbox");
    for (const control of controls) {
      await expect(control.getBoundingClientRect().right).toBeLessThanOrEqual(frameRect.right + 0.5);
    }
  });
};

// エディタ幅1080pxのときのツールバーの幅（webview と #root の左右の余白を引いた値）
export const OneRowAt1080: Story = {
  ...fixedWidthStory(1000),
  name: "エディタ幅1080pxで1段に収まる",
  play: async ({ canvasElement }) => expectWrappedWithin(canvasElement, 36),
};

export const TwoRowsAt600: Story = {
  ...fixedWidthStory(520),
  name: "エディタ幅600pxでは折り返して2段以内に収まる",
  play: async ({ canvasElement }) => expectWrappedWithin(canvasElement, 72),
};

export const DisabledButtons: Story = {
  name: "押せないボタンは説明を表示でき、クリックしても何もしない",
  args: { ...fullToolbarArgs, selectedCellsCount: 0, isRowSelected: false },
  play: async ({ canvas, args }) => {
    const bulkEdit = canvas.getByLabelText("bulk edit");
    await expect(getComputedStyle(bulkEdit).pointerEvents).not.toBe("none");
    await expect(bulkEdit).toHaveAttribute("title");
    await userEvent.click(bulkEdit);
    await expect(args.onBulkEdit).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByLabelText("delete row"));
    await expect(args.onDeleteRow).not.toHaveBeenCalled();
  },
};

export const Light: Story = {
  name: "ライトテーマ",
  args: fullToolbarArgs,
  decorators: [
    (Story) => (
      <div data-theme="light">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("toolbar", { name: "ツールバー" })).toBeVisible();
  },
};

export const Dark: Story = {
  name: "ダークテーマ",
  args: fullToolbarArgs,
  decorators: [
    (Story) => (
      <div data-theme="dark" style={{ backgroundColor: "#1e1e1e" }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("toolbar", { name: "ツールバー" })).toBeVisible();
  },
};
