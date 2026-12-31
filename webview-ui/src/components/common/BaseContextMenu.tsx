import { VscodeContextMenu } from "@vscode-elements/react-elements";
import { FC, Ref, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef } from "react";
import { fitMenuPosition } from "@/utilities/menuPosition";
import styles from "./BaseContextMenu.module.scss";

export interface ContextMenuItem {
  label: string;
  keybinding: string;
  value: string;
  tabindex: number;
  /** true なら区切り線（label などは使われない） */
  separator?: boolean;
}

/** 区切り線 */
export const menuSeparator = (value: string): ContextMenuItem => ({
  label: "",
  keybinding: "",
  value,
  tabindex: -1,
  separator: true,
});

/** 切り取り・コピー・貼り付け・値のクリア（行・列・セルのメニューで共通） */
export const CLIPBOARD_MENU_VALUES = ["cut", "copy", "paste", "clear"] as const;
export type ClipboardMenuValue = (typeof CLIPBOARD_MENU_VALUES)[number];
export const isClipboardMenuValue = (value: string): value is ClipboardMenuValue =>
  (CLIPBOARD_MENU_VALUES as readonly string[]).includes(value);

export const clipboardMenuItems = (
  formatShortcut: (shortcut: string) => string
): ContextMenuItem[] => [
  { label: "切り取り", keybinding: formatShortcut("Mod+X"), value: "cut", tabindex: 0 },
  { label: "コピー", keybinding: formatShortcut("Mod+C"), value: "copy", tabindex: 0 },
  { label: "貼り付け", keybinding: formatShortcut("Mod+V"), value: "paste", tabindex: 0 },
  { label: "値をクリア", keybinding: "Delete", value: "clear", tabindex: 0 },
  menuSeparator("clipboardSeparator"),
];

interface BaseContextMenuProps {
  isContextMenuOpen: boolean;
  menuRef: Ref<HTMLElement>;
  contextMenuProps: { itemIdx: number; top: number; left: number } | null;
  onSelect: (value: string) => void;
  onClose: () => void;
  className?: string;
  data: ContextMenuItem[];
}

type OpenContextMenuProps = Omit<BaseContextMenuProps, "isContextMenuOpen" | "contextMenuProps"> & {
  top: number;
  left: number;
};

/** Lit 製の要素は描画完了を updateComplete で通知する */
type LitElementLike = Element & { updateComplete?: Promise<unknown> };

const menuItemsOf = (menu: HTMLElement) => [
  ...(menu.shadowRoot?.querySelectorAll<LitElementLike>("vscode-context-menu-item") ?? []),
];

/** 何も選んでいなければ先頭の項目を選ぶ。vscode-context-menu は下キーで選択を進める */
const selectFirstItemIfNone = (menu: HTMLElement) => {
  if (!menuItemsOf(menu).some((item) => item.hasAttribute("selected"))) {
    menu.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown" }));
  }
};

/** 開いている間のメニュー。開閉のたびにマウントし直す */
const OpenContextMenu: FC<OpenContextMenuProps> = ({
  menuRef,
  top,
  left,
  onSelect,
  onClose,
  className,
  data,
}) => {
  const hostRef = useRef<HTMLElement | null>(null);
  useImperativeHandle(menuRef, () => hostRef.current as HTMLElement, []);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // 開く前のフォーカス位置を覚え、メニューにフォーカスがあるまま閉じたら戻す。
  // メニュー自身がフォーカスを取るのは描画完了後なので、ここではまだ移っていない
  useLayoutEffect(() => {
    const host = hostRef.current;
    const previous = document.activeElement;
    return () => {
      const active = document.activeElement;
      const hasFocus = active === document.body || (host?.contains(active) ?? false);
      if (hasFocus && previous instanceof HTMLElement && previous.isConnected) {
        previous.focus({ preventScroll: true });
      }
    };
  }, []);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }
    // メニューの処理より前: 未選択で上キーを押すと選択が壊れるため、先頭を選んでから渡す
    const prepare = (e: KeyboardEvent) => {
      if (e.key === "ArrowUp") {
        selectFirstItemIfNone(host);
      }
    };
    // メニューの処理より後: 表の移動や削除などに使われないよう、キー入力は外へ伝えない
    const consume = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) {
        return;
      }
      e.stopPropagation();
      if (e.key === "Escape" || e.key === "Tab") {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    host.addEventListener("keydown", prepare, { capture: true });
    host.addEventListener("keydown", consume);
    return () => {
      host.removeEventListener("keydown", prepare, { capture: true });
      host.removeEventListener("keydown", consume);
    };
  }, []);

  // 描画して大きさが分かってから、画面内に収まる位置へ動かして先頭の項目を選ぶ
  const arrange = useCallback(async () => {
    const host: (HTMLElement & LitElementLike) | null = hostRef.current;
    if (host === null) {
      return;
    }
    await host.updateComplete;
    await Promise.all(menuItemsOf(host).flatMap((item) => item.updateComplete ?? []));
    const { width, height } = host.getBoundingClientRect();
    const position = fitMenuPosition(
      { top, left },
      { width, height },
      { width: window.innerWidth, height: window.innerHeight }
    );
    host.style.top = `${position.top}px`;
    host.style.left = `${position.left}px`;
    selectFirstItemIfNone(host);
  }, [top, left]);

  useEffect(() => {
    void arrange();
  }, [arrange]);

  return (
    <VscodeContextMenu
      ref={hostRef as never}
      show={true}
      className={`${styles.contextMenu} ${className || ""}`}
      data={data}
      onVscContextMenuSelect={(item) => {
        onSelect(item.detail.value);
        onClose();
      }}
      style={{
        top: `${top}px`,
        left: `${left}px`,
      }}
    />
  );
};

export const BaseContextMenu: FC<BaseContextMenuProps> = ({
  isContextMenuOpen,
  contextMenuProps,
  ...props
}) => {
  if (!isContextMenuOpen || !contextMenuProps) return null;

  return <OpenContextMenu {...props} top={contextMenuProps.top} left={contextMenuProps.left} />;
};
