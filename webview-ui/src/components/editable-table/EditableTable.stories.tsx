import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn, expect, userEvent, waitFor } from "storybook/test";
import { EditableTable } from "@/components/editable-table/EditableTable";

const meta = {
  title: "components/editable-table/EditableTable",
  component: EditableTable,
  args: {
    csvArray: [
      ["A", "B", "CCCCCCCCCCCCCCCCC", "D", "E"],
      ["1", "11", "111", "1111", "1\n1\n1\n1\n1"],
      ["2", "22", "222", "2222", "22222"],
      ["", "", "", "", ""],
      ["3", "33", "333", "3333", "33333"],
      ["", "", "", "", ""],
      ["", "", "", "", ""],
      ["4", "44", "444", "4444", "44444"],
      ["", "", "", "", ""],
    ],
    theme: "light",
    setCSVArray: fn(),
    onApply: fn(),
  },
} satisfies Meta<typeof EditableTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    const table = canvas.getByRole("table");
    await expect(table).toBeInTheDocument();
  },
};

export const Light: Story = {
  args: {
    theme: "light",
  },
};

export const Dark: Story = {
  args: {
    theme: "dark",
  },
};

export const EmptyData: Story = {
  args: {
    csvArray: [["Column 1", "Column 2", "Column 3"]],
  },
};

export const LargeDataset: Story = {
  args: {
    csvArray: [
      ["ID", "Name", "Email", "Department", "Salary", "StartDate", "Status"],
      ...Array.from({ length: 100 }, (_, i) => [
        String(i + 1),
        `Employee ${i + 1}`,
        `employee${i + 1}@company.com`,
        ["Engineering", "Marketing", "Sales", "HR"][i % 4],
        String(50000 + i * 1000),
        `2023-0${(i % 12) + 1}-01`,
        ["Active", "Inactive"][i % 2],
      ]),
    ],
  },
};

export const JapaneseData: Story = {
  args: {
    csvArray: [
      ["名前", "年齢", "都市", "国"],
      ["田中太郎", "30", "東京", "日本"],
      ["佐藤花子", "25", "大阪", "日本"],
      ["鈴木一郎", "35", "名古屋", "日本"],
      ["高橋美子", "28", "福岡", "日本"],
      ["渡辺健太", "32", "札幌", "日本"],
    ],
  },
};

export const Empty: Story = {
  args: {
    csvArray: [],
  },
};

export const AutoFillSeries: Story = {
  name: "選択範囲をフィルハンドルで下へ続けると、フィルした範囲が選択される",
  args: {
    csvArray: [["date"], ["2024-01-30"], ["2024-01-31"], [""], [""]],
    setCSVArray: fn(),
  },
  decorators: [
    (Story) => (
      <div style={{ height: "400px", width: "800px" }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement, args }) => {
    const cellAt = (row: number) =>
      canvasElement.querySelector<HTMLElement>(
        `tr[data-view-row-index="${row}"] td[data-col-index="0"] > div[role="button"]`
      )!;
    const handle = () => canvasElement.querySelector<HTMLElement>('[aria-label="Auto fill handle"]');

    await waitFor(() => expect(cellAt(3)).not.toBeNull());
    await userEvent.pointer([
      { keys: "[MouseLeft>]", target: cellAt(0) },
      { target: cellAt(1) },
      { keys: "[/MouseLeft]" },
    ]);
    await waitFor(() => expect(cellAt(1)).toContainElement(handle()));

    await userEvent.pointer([
      { keys: "[MouseLeft>]", target: handle()! },
      { target: cellAt(3) },
      { keys: "[/MouseLeft]" },
    ]);

    await expect(args.setCSVArray).toHaveBeenLastCalledWith([
      ["date"],
      ["2024-01-30"],
      ["2024-01-31"],
      ["2024-02-01"],
      ["2024-02-02"],
    ]);
    // ハンドルはフィルした範囲を含む選択の右下へ移る
    await waitFor(() => expect(cellAt(3)).toContainElement(handle()));
    await waitFor(() => expect(canvasElement.textContent).toContain("コピー (4セル)"));
  },
};
