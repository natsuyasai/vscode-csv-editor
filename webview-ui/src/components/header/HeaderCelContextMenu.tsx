import { FC, Ref } from "react";
import { formatShortcut } from "@/utilities/shortcutLabel";
import { BaseContextMenu, ContextMenuItem } from "../common/BaseContextMenu";

interface HeaderCelContextMenuProps {
  isContextMenuOpen: boolean;
  menuRef: Ref<HTMLElement>;
  contextMenuProps: { itemIdx: number; top: number; left: number } | null;
  onSelect: (value: string) => void;
  onClose: () => void;
  className?: string;
}

// ショートカット表記は実行環境で変わるため、開くときに作る
const headerCelMenuData = (): ContextMenuItem[] => [
  {
    label: "列を削除",
    keybinding: formatShortcut("Mod+Shift+D"),
    value: "deleteHeaderCel",
    tabindex: 0,
  },
  {
    label: "左に列を挿入",
    keybinding: formatShortcut("Mod+Shift+L"),
    value: "insertHeaderCelLeft",
    tabindex: 1,
  },
  {
    label: "右に列を挿入",
    keybinding: formatShortcut("Mod+Shift+R"),
    value: "insertHeaderCelRight",
    tabindex: 2,
  },
];

export const HeaderCelContextMenu: FC<HeaderCelContextMenuProps> = (props) => {
  return <BaseContextMenu {...props} data={headerCelMenuData()} />;
};
