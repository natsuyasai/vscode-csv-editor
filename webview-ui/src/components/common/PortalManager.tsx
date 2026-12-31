import { FC, RefObject } from "react";
import { createPortal } from "react-dom";
import { HeaderCelContextMenu } from "@/components/header/HeaderCelContextMenu";
import { Search, type SearchProps } from "@/components/header/Search";
import { RowContextMenu } from "@/components/table-row/RowContextMenu";

interface ContextMenuProps {
  itemIdx: number;
  top: number;
  left: number;
}

interface RowContextMenuComponentProps {
  /** セルから開いたときの対象の列数（列の操作を出す） */
  columnCount?: number;
  /** 対象の行数 */
  count?: number;
  isContextMenuOpen: boolean;
  menuRef: RefObject<HTMLElement | null>;
  contextMenuProps: ContextMenuProps | null;
  className: string;
  onSelect: (value: string) => void;
  onClose: () => void;
}

interface HeaderContextMenuComponentProps {
  /** 対象の列数 */
  count?: number;
  isContextMenuOpen: boolean;
  menuRef: RefObject<HTMLElement | null>;
  contextMenuProps: ContextMenuProps | null;
  className: string;
  onSelect: (value: string) => void;
  onClose: () => void;
}

interface Props {
  // Search関連
  isShowSearch: boolean;
  searchProps: SearchProps;

  // Row Context Menu関連
  isRowContextMenuOpen: boolean;
  rowContextMenuProps: RowContextMenuComponentProps;

  // Header Context Menu関連
  isHeaderContextMenuOpen: boolean;
  headerContextMenuProps: HeaderContextMenuComponentProps;
}

export const PortalManager: FC<Props> = ({
  isShowSearch,
  searchProps,
  isRowContextMenuOpen,
  rowContextMenuProps,
  isHeaderContextMenuOpen,
  headerContextMenuProps,
}) => {
  return (
    <>
      {isShowSearch && createPortal(<Search {...searchProps} />, document.body)}

      {isRowContextMenuOpen &&
        createPortal(<RowContextMenu {...rowContextMenuProps} />, document.body)}

      {isHeaderContextMenuOpen &&
        createPortal(<HeaderCelContextMenu {...headerContextMenuProps} />, document.body)}
    </>
  );
};
