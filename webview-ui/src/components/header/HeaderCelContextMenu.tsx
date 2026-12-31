import { FC, Ref } from "react";
import { formatShortcut } from "@/utilities/shortcutLabel";
import { BaseContextMenu, clipboardMenuItems, ContextMenuItem } from "../common/BaseContextMenu";

interface HeaderCelContextMenuProps {
  isContextMenuOpen: boolean;
  menuRef: Ref<HTMLElement>;
  contextMenuProps: { itemIdx: number; top: number; left: number } | null;
  onSelect: (value: string) => void;
  onClose: () => void;
  className?: string;
  /** 対象の列数。2以上なら項目に件数を出す */
  count?: number;
}

// ショートカット表記は実行環境で変わるため、開くときに作る
const headerCelMenuData = (columns: string): ContextMenuItem[] => [
  ...clipboardMenuItems(formatShortcut),
  {
    label: `${columns}を削除`,
    keybinding: formatShortcut("Mod+Shift+D"),
    value: "deleteHeaderCel",
    tabindex: 0,
  },
  {
    label: `左に${columns}を挿入`,
    keybinding: formatShortcut("Mod+Shift+L"),
    value: "insertHeaderCelLeft",
    tabindex: 1,
  },
  {
    label: `右に${columns}を挿入`,
    keybinding: formatShortcut("Mod+Shift+R"),
    value: "insertHeaderCelRight",
    tabindex: 2,
  },
];

export const HeaderCelContextMenu: FC<HeaderCelContextMenuProps> = ({ count = 1, ...props }) => {
  return <BaseContextMenu {...props} data={headerCelMenuData(count > 1 ? `${count}列` : "列")} />;
};
