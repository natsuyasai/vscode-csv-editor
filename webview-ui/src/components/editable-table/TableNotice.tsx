import { VscodeButton } from "@vscode-elements/react-elements";
import { FC } from "react";
import styles from "./TableNotice.module.scss";

interface TableNoticeProps {
  message: string;
  /** 次の操作を示すボタン（任意） */
  actionLabel?: string;
  onAction?: () => void;
}

/** 表に表示する行がないときの案内 */
export const TableNotice: FC<TableNoticeProps> = ({ message, actionLabel, onAction }) => (
  <div className={styles.notice}>
    <p role="status" className={styles.message}>
      {message}
    </p>
    {actionLabel && onAction && (
      <VscodeButton tabIndex={0} onClick={onAction}>
        {actionLabel}
      </VscodeButton>
    )}
  </div>
);
