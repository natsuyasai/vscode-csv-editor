import { FC, useEffect, useId, useRef, useState } from "react";
import { isImeComposing } from "../../utilities/ime";
import styles from "./TextInputDialog.module.scss";

export interface TextInputDialogProps {
  title: string;
  /** 入力欄のラベル */
  label: string;
  onApply: (value: string) => void;
  onCancel: () => void;
}

/**
 * 値を1つ入力するモーダルダイアログ。
 * VSCodeのwebviewでは window.prompt が使えないため、その代わりに使う
 */
export const TextInputDialog: FC<TextInputDialogProps> = ({ title, label, onApply, onCancel }) => {
  const [value, setValue] = useState("");
  const titleId = useId();
  const inputId = useId();
  const overlayRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // 背景を含むダイアログ全体のキーと、外側のクリックを扱うため、要素に直接登録する
  useEffect(() => {
    const overlay = overlayRef.current;
    if (overlay === null) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // 表のショートカットへ伝えない。保存(Ctrl/Cmd+S)だけは通す
      const isSave = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s";
      if (!isSave) {
        e.stopPropagation();
      }
      // IME変換中のキー(変換確定のEnterなど)は確定・キャンセルに使わない
      if (isImeComposing({ nativeEvent: e, keyCode: e.keyCode })) {
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      } else if (e.key === "Enter" && e.target === inputRef.current) {
        e.preventDefault();
        onApply(value);
      } else if (e.key === "Tab") {
        // フォーカスをダイアログの中で一周させる（先頭は入力欄、末尾はキャンセル）
        const [edge, next] = e.shiftKey
          ? [inputRef.current, cancelRef.current]
          : [cancelRef.current, inputRef.current];
        if (e.target === edge) {
          e.preventDefault();
          next?.focus();
        }
      }
    };
    // ダイアログの外側を押してもフォーカスを移さない（移ると表のショートカットが効いてしまう）
    const handleMouseDown = (e: MouseEvent) => {
      if (e.target === overlay) {
        e.preventDefault();
      }
    };

    overlay.addEventListener("keydown", handleKeyDown);
    overlay.addEventListener("mousedown", handleMouseDown);
    return () => {
      overlay.removeEventListener("keydown", handleKeyDown);
      overlay.removeEventListener("mousedown", handleMouseDown);
    };
  }, [value, onApply, onCancel]);

  return (
    <div ref={overlayRef} className={styles.overlay}>
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <h2 id={titleId} className={styles.title}>
          {title}
        </h2>
        <label className={styles.label} htmlFor={inputId}>
          {label}
        </label>
        <input
          ref={inputRef}
          id={inputId}
          className={styles.input}
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <div className={styles.actions}>
          <button type="button" className={styles.applyButton} onClick={() => onApply(value)}>
            適用
          </button>
          <button ref={cancelRef} type="button" className={styles.cancelButton} onClick={onCancel}>
            キャンセル
          </button>
        </div>
      </div>
    </div>
  );
};
