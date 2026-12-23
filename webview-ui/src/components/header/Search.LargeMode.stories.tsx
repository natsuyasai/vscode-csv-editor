import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { LargeApp } from "@/large/LargeApp/LargeApp";
import { createLargeMessageHub } from "@/large/LargeApp/largeMessageHub";
import { FakeLargeExtension } from "@/test-utils/fakeLargeExtension";

/**
 * 検索欄（Search）は大容量モードと共有する。検索中にフォーカスが検索欄に残ることを
 * 大容量モードの画面でも確かめる
 */
const HEADER = ["id", "name", "city"];
const ROW_COUNT = 1000;

const current: { ext?: FakeLargeExtension } = {};
const ext = () => {
  if (!current.ext) throw new Error("拡張機能の代役が無い");
  return current.ext;
};

function Harness() {
  const [{ hub, fake }] = useState(() => {
    const hub = createLargeMessageHub();
    const fake = new FakeLargeExtension({
      header: HEADER,
      rowCount: ROW_COUNT,
      autoRows: true,
      deliver: (message) => hub.dispatch(message),
    });
    current.ext = fake;
    return { hub, fake };
  });
  return (
    <LargeApp
      init={{
        type: "large/init",
        header: HEADER,
        rowCount: ROW_COUNT,
        indexing: false,
        encoding: "utf-8",
        restrictions: [],
      }}
      theme="light"
      messages={hub}
      postMessage={fake.post}
    />
  );
}

const meta: Meta<typeof Harness> = {
  title: "components/header/Search/大容量モード",
  component: Harness,
  parameters: { layout: "fullscreen" },
};

export default meta;
type Story = StoryObj<typeof Harness>;

const textfield = () => document.body.querySelector("vscode-textfield");

export const KeepFocusInSearch: Story = {
  name: "検索中はフォーカスが検索欄に残る",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole("rowheader", { name: "1" })).toBeVisible());
    await userEvent.keyboard("{Control>}f{/Control}");
    const input = await waitFor(() => {
      const element = textfield()?.shadowRoot?.querySelector("input");
      if (!element) throw new Error("検索欄の input が無い");
      return element;
    });
    await waitFor(() => expect(document.activeElement).toBe(textfield()));

    await userEvent.type(input, "name-5{Enter}");
    await waitFor(() => expect(ext().sent("large/search")).toHaveLength(1));
    ext().found(ext().last("large/search").jobId, { row: 4, col: 1 });
    await expect(await canvas.findByRole("gridcell", { selected: true })).toHaveTextContent(
      "name-5"
    );
    await expect(document.activeElement).toBe(textfield());

    // Shift+Enter は前の一致を探す
    await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
    await waitFor(() => expect(ext().sent("large/search")).toHaveLength(2));
    await expect(ext().last("large/search")).toMatchObject({ direction: "backward" });
    await expect(document.activeElement).toBe(textfield());

    // 開いたままの Ctrl+F は閉じずに検索語を全選択する
    await userEvent.keyboard("{Control>}f{/Control}");
    await expect(textfield()).not.toBeNull();
    await expect(input.selectionEnd).toBe("name-5".length);
  },
};
