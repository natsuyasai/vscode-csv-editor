import { FC } from "react";
import { formatShortcut } from "@/utilities/shortcutLabel";
import { BaseContextMenu, ContextMenuItem } from "../common/BaseContextMenu";

interface RowContextMenuProps {
  isContextMenuOpen: boolean;
  menuRef: React.RefObject<HTMLElement | null>;
  contextMenuProps: { itemIdx: number; top: number; left: number } | null;
  onSelect: (value: string) => void;
  onClose: () => void;
  className?: string;
  /** 対象の行数。2以上なら項目に件数を出す */
  count?: number;
}

// ショートカット表記は実行環境で変わるため、開くときに作る
const rowMenuData = (rows: string): ContextMenuItem[] => [
  {
    label: `${rows}を削除`,
    keybinding: formatShortcut("Mod+Shift+D"),
    value: "deleteRow",
    tabindex: 0,
  },
  {
    label: `上に${rows}を挿入`,
    keybinding: formatShortcut("Mod+Shift+I"),
    value: "insertRowAbove",
    tabindex: 1,
  },
  {
    label: `下に${rows}を挿入`,
    keybinding: formatShortcut("Mod+Shift+B"),
    value: "insertRowBelow",
    tabindex: 2,
  },
];

export const RowContextMenu: FC<RowContextMenuProps> = ({ count = 1, ...props }) => {
  return <BaseContextMenu {...props} data={rowMenuData(count > 1 ? `${count}行` : "行")} />;
};
