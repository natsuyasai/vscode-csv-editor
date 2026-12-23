import { VscodeButton } from "@vscode-elements/react-elements";
import { FC, ReactNode } from "react";
import styles from "./Header.module.scss";

interface ToolbarButtonProps {
  /** アクセシブルネーム */
  label: string;
  /** 日本語の説明（ホバーで表示する。ショートカットがあれば含める） */
  title: string;
  onClick: () => void;
  disabled?: boolean;
  /** 強調表示（主要な操作、または有効になっている切り替え） */
  primary?: boolean;
  /** 切り替えボタンの状態 */
  pressed?: boolean;
  /** アイコン（必要なら短い文字も添える） */
  children: ReactNode;
}

export const ToolbarButton: FC<ToolbarButtonProps> = ({
  label,
  title,
  onClick,
  disabled = false,
  primary = false,
  pressed,
  children,
}) => (
  <VscodeButton
    tabIndex={0}
    aria-label={label}
    aria-pressed={pressed}
    title={title}
    className={styles.button}
    disabled={disabled}
    {...(primary ? {} : { secondary: true })}
    onClick={() => {
      // 説明を表示できるようポインタ操作を受け付けているため、押せない間は自分で無視する
      if (!disabled) {
        onClick();
      }
    }}
  >
    {children}
  </VscodeButton>
);
