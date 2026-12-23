import type { Meta, StoryObj } from "@storybook/react-vite";
import { FC, useEffect } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { useContextMenu } from "@/hooks/useContextMenu";
import { BaseContextMenu, ContextMenuItem } from "./BaseContextMenu";

const items: ContextMenuItem[] = [
  { label: "行を削除", keybinding: "Ctrl+Shift+D", value: "first", tabindex: 0 },
  { label: "上に行を挿入", keybinding: "Ctrl+Shift+I", value: "second", tabindex: 1 },
  { label: "下に行を挿入", keybinding: "Ctrl+Shift+B", value: "third", tabindex: 2 },
];

interface HarnessProps {
  /** 指定すると画面の右下の端でメニューを開く */
  atBottomRight?: boolean;
  onSelect: (value: string) => void;
  /** メニューの外(document)まで届いたキー入力 */
  onDocumentKeyDown: (key: string) => void;
}

const Harness: FC<HarnessProps> = ({ atBottomRight, onSelect, onDocumentKeyDown }) => {
  const { contextMenuProps, setContextMenuProps, menuRef, isContextMenuOpen } = useContextMenu();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => onDocumentKeyDown(e.key);
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onDocumentKeyDown]);

  return (
    <div style={{ height: "100vh" }}>
      <button
        type="button"
        onClick={() =>
          setContextMenuProps({
            itemIdx: 0,
            top: atBottomRight ? window.innerHeight - 2 : 40,
            left: atBottomRight ? window.innerWidth - 2 : 40,
          })
        }
      >
        メニューを開く
      </button>
      <button type="button" style={{ marginLeft: 400 }}>
        別の要素
      </button>
      <BaseContextMenu
        isContextMenuOpen={isContextMenuOpen}
        menuRef={menuRef}
        contextMenuProps={contextMenuProps}
        onSelect={onSelect}
        onClose={() => setContextMenuProps(null)}
        data={items}
      />
    </div>
  );
};

const meta: Meta<typeof Harness> = {
  title: "components/common/BaseContextMenu",
  component: Harness,
  args: {
    onSelect: fn(),
    onDocumentKeyDown: fn(),
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

const menuElement = () => document.body.querySelector<HTMLElement>("vscode-context-menu");

const menuItems = () => [
  ...(menuElement()?.shadowRoot?.querySelectorAll<HTMLElement>("vscode-context-menu-item") ?? []),
];

const selectedValue = () =>
  menuItems()
    .find((item) => item.hasAttribute("selected"))
    ?.getAttribute("value");

const openMenu = async (canvasElement: HTMLElement) => {
  const opener = within(canvasElement).getByRole("button", { name: "メニューを開く" });
  await userEvent.click(opener);
  await waitFor(async () => {
    await expect(menuElement()).toHaveFocus();
    await expect(selectedValue()).toBe("first");
  });
  return opener;
};

export const OpenedNearBottomRight: Story = {
  name: "画面の右下で開いても画面内に収まる",
  args: { atBottomRight: true },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "メニューを開く" }));
    await waitFor(async () => {
      const rect = menuElement()!.getBoundingClientRect();
      await expect(rect.height).toBeGreaterThan(40);
      await expect(rect.bottom).toBeLessThanOrEqual(window.innerHeight);
      await expect(rect.right).toBeLessThanOrEqual(window.innerWidth);
      await expect(rect.top).toBeGreaterThanOrEqual(0);
      await expect(rect.left).toBeGreaterThanOrEqual(0);
    });
  },
};

export const SelectByKeyboard: Story = {
  name: "開くとフォーカスが移り、下キーとEnterで選んで元の要素へ戻る",
  play: async ({ canvasElement, args }) => {
    const opener = await openMenu(canvasElement);
    await userEvent.keyboard("{ArrowDown}");
    await waitFor(() => expect(selectedValue()).toBe("second"));
    await userEvent.keyboard("{Enter}");

    await expect(args.onSelect).toHaveBeenCalledWith("second");
    await waitFor(() => expect(menuElement()).toBeNull());
    await expect(opener).toHaveFocus();
    // メニュー内のキー操作は、表のセル移動などに使われないようメニューの外へ伝えない
    await expect(args.onDocumentKeyDown).not.toHaveBeenCalledWith("ArrowDown");
    await expect(args.onDocumentKeyDown).not.toHaveBeenCalledWith("Enter");
  },
};

export const WrapWithArrowUp: Story = {
  name: "先頭で上キーを押すと末尾を選ぶ",
  play: async ({ canvasElement, args }) => {
    await openMenu(canvasElement);
    await userEvent.keyboard("{ArrowUp}");
    await waitFor(() => expect(selectedValue()).toBe("third"));
    await userEvent.keyboard("{Enter}");
    await expect(args.onSelect).toHaveBeenCalledWith("third");
  },
};

export const ArrowUpAfterPointerLeft: Story = {
  name: "マウスが項目から離れた後でも上キーで末尾から選べる",
  play: async ({ canvasElement }) => {
    await openMenu(canvasElement);
    await userEvent.hover(menuItems()[1]);
    await userEvent.unhover(menuItems()[1]);
    await waitFor(() => expect(selectedValue()).toBeUndefined());
    await userEvent.keyboard("{ArrowUp}");
    await waitFor(() => expect(selectedValue()).toBe("third"));
  },
};

export const CloseByEscape: Story = {
  name: "Escapeで閉じて元の要素へ戻り、もう一度開ける",
  play: async ({ canvasElement, args }) => {
    const opener = await openMenu(canvasElement);
    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(menuElement()).toBeNull());
    await expect(opener).toHaveFocus();
    await expect(args.onSelect).not.toHaveBeenCalled();
    await openMenu(canvasElement);
  },
};

export const CloseByOutsideClick: Story = {
  name: "外側をクリックして閉じた場合は、クリックした要素のフォーカスを奪わない",
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "メニューを開く" }));
    await waitFor(() => expect(menuElement()).toHaveFocus());
    const other = within(canvasElement).getByRole("button", { name: "別の要素" });
    await userEvent.click(other);

    await waitFor(() => expect(menuElement()).toBeNull());
    await expect(other).toHaveFocus();
  },
};
