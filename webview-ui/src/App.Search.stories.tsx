import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { setInitData } from "@/test-utils/appStoryUtils";
import App from "./App";

const meta: Meta<typeof App> = {
  title: "App/Search",
  component: App,
  parameters: { layout: "fullscreen" },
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

const cellByText = (canvasElement: HTMLElement, text: string) => {
  const cell = Array.from(
    canvasElement.querySelectorAll<HTMLElement>('tbody td[data-col-index] > div[role="button"]')
  ).find((element) => element.textContent === text);
  if (!cell) throw new Error(`cell ${text} not found`);
  return cell;
};

const loadTable = async (canvasElement: HTMLElement) => {
  setInitData();
  await waitFor(() => expect(cellByText(canvasElement, "Alice")).toBeVisible());
};

const textfield = (label: string) =>
  document.body.querySelector(`vscode-textfield[aria-label="${label}"]`);

const inputOf = (label: string) =>
  waitFor(() => {
    const input = textfield(label)?.shadowRoot?.querySelector("input");
    if (!input) throw new Error(`入力欄「${label}」が無い`);
    return input;
  });

const currentMatch = () => document.querySelector('[data-search-match="current"]');

const openSearch = async (query: string) => {
  await userEvent.keyboard("{Control>}f{/Control}");
  const input = await inputOf("検索語");
  await waitFor(() => expect(document.activeElement).toBe(textfield("検索語")));
  await userEvent.type(input, query);
  return input;
};

export const KeepFocusInSearch: Story = {
  name: "検索中はフォーカスが検索欄に残る",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await loadTable(canvasElement);
    await userEvent.click(cellByText(canvasElement, "Bob"));
    const input = await openSearch("a");
    await waitFor(() => expect(currentMatch()).toHaveTextContent("Osaka"));

    // 矢印キーは検索欄のカーソル移動になり、続けて入力した文字はセルに書かれない
    await userEvent.keyboard("{ArrowLeft}{ArrowDown}{ArrowRight}");
    await expect(document.activeElement).toBe(textfield("検索語"));
    await userEvent.type(input, "k");
    await expect(input.value).toBe("ak");
    await waitFor(() => expect(currentMatch()).toHaveTextContent("Osaka"));

    // Enter を2回押してもセルの編集は始まらない
    await userEvent.keyboard("{Enter}{Enter}");
    await expect(document.activeElement).toBe(textfield("検索語"));
    await expect(canvasElement.querySelector("textarea")).toBeNull();
    await expect(cellByText(canvasElement, "Bob")).toBeVisible();

    // Escape で閉じると現在の一致のセルへ移る
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(textfield("検索語")).toBeNull());
    await expect(document.activeElement).toBe(cellByText(canvasElement, "Osaka"));
    await expect(canvas.queryByRole("search")).toBeNull();
  },
};

export const ReplaceAllAndUndo: Story = {
  name: "Ctrl+H ですべて置換して元に戻す",
  play: async ({ canvasElement }) => {
    await loadTable(canvasElement);
    await userEvent.click(cellByText(canvasElement, "Alice"));
    await userEvent.keyboard("{Control>}h{/Control}");
    const search = await inputOf("検索語");
    await waitFor(() => expect(document.activeElement).toBe(textfield("検索語")));
    await userEvent.type(search, "Engineer");
    const replacement = await inputOf("置換後の文字列");
    const body = within(document.body);
    await waitFor(() => expect(body.getByRole("status")).toHaveTextContent("1件中1件目"));
    await userEvent.type(replacement, "SRE");
    await userEvent.click(body.getByRole("button", { name: "すべて置換" }));
    await expect(cellByText(canvasElement, "SRE")).toBeVisible();
    await expect(body.getByRole("status")).toHaveTextContent("1件のセルを置換しました");

    await userEvent.keyboard("{Escape}");
    await userEvent.keyboard("{Control>}z{/Control}");
    await waitFor(() => expect(cellByText(canvasElement, "Engineer")).toBeVisible());
  },
};

/** 3行目と200行目だけが "needle" を含む表 */
const longCsv = () =>
  [
    "id,name",
    ...Array.from({ length: 300 }, (_, i) => {
      const id = i + 1;
      return `r${id},${id === 3 || id === 200 ? `needle-${id}` : `name-${id}`}`;
    }),
  ].join("\n");

export const KeepFocusAcrossScroll: Story = {
  name: "スクロールで描画し直されたセルが検索欄のフォーカスを奪わない",
  play: async ({ canvasElement }) => {
    window.postMessage({ type: "update", payload: longCsv(), epoch: 0 }, "*");
    await waitFor(() => expect(cellByText(canvasElement, "r1")).toBeVisible());
    await userEvent.click(cellByText(canvasElement, "r1"));
    await openSearch("needle");
    await waitFor(() => expect(currentMatch()).toHaveTextContent("needle-3"));

    // 離れた一致へ移ると、2行目は描画されなくなる。
    // アクティブセル(1行目)の行は、キー操作のフォーカスを保つため描画し続ける
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(currentMatch()).toHaveTextContent("needle-200"));
    await waitFor(() => expect(() => cellByText(canvasElement, "r2")).toThrow());
    await expect(cellByText(canvasElement, "r1")).toBeInTheDocument();
    await expect(document.activeElement).toBe(textfield("検索語"));

    // 戻って描画し直されても、フォーカスは検索欄に残る
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(cellByText(canvasElement, "r1")).toBeInTheDocument());
    await waitFor(() => expect(currentMatch()).toHaveTextContent("needle-3"));
    await expect(document.activeElement).toBe(textfield("検索語"));
  },
};
