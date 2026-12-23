import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn, userEvent, expect, waitFor, within } from "storybook/test";
import { Search } from "@/components/header/Search";
import { DEFAULT_SEARCH_OPTIONS } from "@/utilities/tableSearch";

const meta = {
  title: "components/header/Search",
  component: Search,
  args: {
    isMatching: false,
    machedCount: 0,
    searchedSelectedItemIdx: 0,
    onSearch: fn(),
    onNext: fn(),
    onPrevious: fn(),
    onClose: fn(),
  },
  render: function Render(args) {
    return <Search {...args}></Search>;
  },
} satisfies Meta<typeof Search>;

export default meta;
type Story = StoryObj<typeof meta>;

/** vscode-textfield の Shadow DOM 内の input（描画されるまで待つ） */
const inputOf = (canvasElement: HTMLElement, label: string) =>
  waitFor(() => {
    const input = canvasElement
      .querySelector(`vscode-textfield[aria-label="${label}"]`)
      ?.shadowRoot?.querySelector("input");
    if (!input) throw new Error(`入力欄「${label}」が無い`);
    return input;
  });

const host = (canvasElement: HTMLElement, label: string) =>
  canvasElement.querySelector(`vscode-textfield[aria-label="${label}"]`);

export const Default: Story = {
  play: async ({ canvasElement }) => {
    await inputOf(canvasElement, "検索語");
    // 開くと検索欄にフォーカスが当たる
    await waitFor(() => expect(document.activeElement).toBe(host(canvasElement, "検索語")));
  },
};

export const Matching: Story = {
  args: {
    isMatching: true,
    machedCount: 3,
    searchedSelectedItemIdx: 1,
  },
  play: async ({ canvasElement }) => {
    const input = await inputOf(canvasElement, "検索語");
    await expect(input).toBeVisible();
    await userEvent.type(input, "test");
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent("3件中2件目");
  },
};

export const StatusTextOverride: Story = {
  name: "状態表示を差し替えられる",
  args: {
    isMatching: false,
    canNavigate: true,
    statusText: "見つかりません",
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("見つかりません")).toBeVisible();
    const input = await inputOf(canvasElement, "検索語");
    await userEvent.type(input, "abc");
    // 一致件数が無くても canNavigate なら前へ/次へを押せる（未検索の語は先に検索する）
    await userEvent.click(canvas.getByRole("button", { name: "次の一致" }));
    await expect(args.onSearch).toHaveBeenLastCalledWith("abc", "forward");
    await userEvent.click(canvas.getByRole("button", { name: "次の一致" }));
    await expect(args.onNext).toHaveBeenCalledTimes(1);
    await userEvent.click(canvas.getByRole("button", { name: "前の一致" }));
    await expect(args.onPrevious).toHaveBeenCalledTimes(1);
  },
};

export const Incremental: Story = {
  name: "入力中に検索し、Enter・F3 で前後へ移る",
  args: { incremental: true, isMatching: true, machedCount: 3 },
  play: async ({ canvasElement, args }) => {
    const input = await inputOf(canvasElement, "検索語");
    await userEvent.type(input, "abc");
    // 入力が止まってから1回だけ検索する
    await waitFor(() => expect(args.onSearch).toHaveBeenCalledTimes(1));
    await expect(args.onSearch).toHaveBeenLastCalledWith("abc", "forward");

    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{Enter}");
    await expect(args.onNext).toHaveBeenCalledTimes(2);
    await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
    await expect(args.onPrevious).toHaveBeenCalledTimes(1);
    await userEvent.keyboard("{F3}");
    await expect(args.onNext).toHaveBeenCalledTimes(3);
    await userEvent.keyboard("{Shift>}{F3}{/Shift}");
    await expect(args.onPrevious).toHaveBeenCalledTimes(2);
    // フォーカスは検索欄に残る
    await expect(document.activeElement).toBe(host(canvasElement, "検索語"));

    // ボタンを押してもフォーカスは検索欄に残る
    await userEvent.click(within(canvasElement).getByRole("button", { name: "次の一致" }));
    await expect(args.onNext).toHaveBeenCalledTimes(4);
    await expect(document.activeElement).toBe(host(canvasElement, "検索語"));

    // 入力欄を空にすると検索結果を消す（Shadow DOM 内の input には clear が使えないためキーで消す）
    await userEvent.type(input, "{Backspace>3}", {
      initialSelectionStart: 3,
      initialSelectionEnd: 3,
    });
    await waitFor(() => expect(args.onSearch).toHaveBeenLastCalledWith("", "forward"));
  },
};

export const SubmitByEnter: Story = {
  name: "Enter で検索を始める（大容量モード）",
  args: { canNavigate: true },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const input = await inputOf(canvasElement, "検索語");
    await userEvent.type(input, "abc");
    await new Promise((resolve) => setTimeout(resolve, 400));
    // 入力しただけでは検索しない
    await expect(args.onSearch).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{Enter}");
    await expect(args.onSearch).toHaveBeenCalledTimes(2);
    await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
    await expect(args.onPrevious).toHaveBeenCalledTimes(1);
    await expect(document.activeElement).toBe(host(canvasElement, "検索語"));
    // 切り替えと置換は出さない
    await expect(canvas.queryByRole("button", { name: "大文字と小文字を区別" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "置換欄の表示切り替え" })).toBeNull();
  },
};

export const RefocusAndClose: Story = {
  name: "Ctrl+F で検索語を全選択し、Escape で閉じる",
  play: async ({ canvasElement, args }) => {
    const input = await inputOf(canvasElement, "検索語");
    await userEvent.type(input, "abc");
    await userEvent.tab();
    await expect(document.activeElement).not.toBe(host(canvasElement, "検索語"));
    await userEvent.keyboard("{Control>}f{/Control}");
    await expect(document.activeElement).toBe(host(canvasElement, "検索語"));
    await expect(input.selectionStart).toBe(0);
    await expect(input.selectionEnd).toBe(3);
    await expect(args.onClose).not.toHaveBeenCalled();
    await userEvent.keyboard("{Escape}");
    await expect(args.onClose).toHaveBeenCalledTimes(1);
  },
};

export const MatchOptions: Story = {
  name: "一致の条件を切り替える",
  args: { options: DEFAULT_SEARCH_OPTIONS, onOptionsChange: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "大文字と小文字を区別" }));
    await expect(args.onOptionsChange).toHaveBeenLastCalledWith({
      caseSensitive: true,
      wholeCell: false,
    });
    await userEvent.click(canvas.getByRole("button", { name: "セル全体が一致" }));
    await expect(args.onOptionsChange).toHaveBeenLastCalledWith({
      caseSensitive: false,
      wholeCell: true,
    });
    await expect(canvas.getByRole("button", { name: "セル全体が一致" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
  },
};

export const Replace: Story = {
  name: "置換欄",
  args: {
    incremental: true,
    isMatching: true,
    machedCount: 2,
    replace: { onReplace: fn(), onReplaceAll: fn() },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const search = await inputOf(canvasElement, "検索語");
    await expect(host(canvasElement, "置換後の文字列")).toBeNull();
    await userEvent.type(search, "abc");
    await waitFor(() => expect(args.onSearch).toHaveBeenCalled());

    await userEvent.keyboard("{Control>}h{/Control}");
    const replacement = await inputOf(canvasElement, "置換後の文字列");
    await userEvent.type(replacement, "xyz{Enter}");
    await expect(args.replace?.onReplace).toHaveBeenLastCalledWith("xyz");
    await userEvent.click(canvas.getByRole("button", { name: "置換" }));
    await expect(args.replace?.onReplace).toHaveBeenCalledTimes(2);
    await userEvent.click(canvas.getByRole("button", { name: "すべて置換" }));
    await expect(args.replace?.onReplaceAll).toHaveBeenLastCalledWith("xyz");

    await userEvent.click(canvas.getByRole("button", { name: "置換欄の表示切り替え" }));
    await expect(host(canvasElement, "置換後の文字列")).toBeNull();
  },
};

export const ReplaceOpened: Story = {
  name: "置換欄を開いた状態",
  args: {
    isMatching: true,
    machedCount: 12,
    searchedSelectedItemIdx: 3,
    options: DEFAULT_SEARCH_OPTIONS,
    onOptionsChange: fn(),
    replace: { onReplace: fn(), onReplaceAll: fn(), defaultOpen: true },
  },
};
