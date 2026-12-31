import { FC } from "react";
import { formatShortcut } from "@/utilities/shortcutLabel";
import {
  BaseContextMenu,
  clipboardMenuItems,
  ContextMenuItem,
  menuSeparator,
} from "../common/BaseContextMenu";

interface RowContextMenuProps {
  isContextMenuOpen: boolean;
  menuRef: React.RefObject<HTMLElement | null>;
  contextMenuProps: { itemIdx: number; top: number; left: number } | null;
  onSelect: (value: string) => void;
  onClose: () => void;
  className?: string;
  /** 対象の行数。2以上なら項目に件数を出す */
  count?: number;
  /** セルから開いたときの、対象の列数。指定すると列の操作も出す（行番号から開いたときは出さない） */
  columnCount?: number;
}

// ショートカット表記は実行環境で変わるため、開くときに作る
const rowMenuData = (rows: string, columns: string | null): ContextMenuItem[] => [
  ...clipboardMenuItems(formatShortcut),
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
  ...(columns === null
    ? []
    : [
        menuSeparator("columnSeparator"),
        {
          label: `左に${columns}を挿入`,
          keybinding: formatShortcut("Mod+Shift+L"),
          value: "insertColLeft",
          tabindex: 3,
        },
        {
          label: `右に${columns}を挿入`,
          keybinding: formatShortcut("Mod+Shift+R"),
          value: "insertColRight",
          tabindex: 4,
        },
        { label: `${columns}を削除`, keybinding: "", value: "deleteCol", tabindex: 5 },
      ]),
];

const counted = (count: number, unit: string) => (count > 1 ? `${count}${unit}` : unit);

export const RowContextMenu: FC<RowContextMenuProps> = ({ count = 1, columnCount, ...props }) => {
  return (
    <BaseContextMenu
      {...props}
      data={rowMenuData(
        counted(count, "行"),
        columnCount === undefined ? null : counted(columnCount, "列")
      )}
    />
  );
};
