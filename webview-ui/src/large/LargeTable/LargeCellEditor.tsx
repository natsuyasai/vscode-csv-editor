import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { isImeComposing } from "../../utilities/ime";
import styles from "./LargeTable.module.scss";

/**
 * 確定後の選択の移動（down / up: Enter・Shift+Enter や矢印キーで下・上へ、next / prev: Tab で右・左へ、
 * left / right: 矢印キーで左・右へ、stay: 移動しない）
 */
export type CommitMove = "down" | "up" | "next" | "prev" | "left" | "right" | "stay";

/** 入力モードで、確定して移る矢印キー */
const ENTRY_MODE_MOVES: Record<string, CommitMove | undefined> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

export interface LargeCellEditorProps {
  value: string;
  /** スクリーンリーダー向けの名前（セル用・ヘッダー用で分ける） */
  label: string;
  /** true なら複数行のテキストエリア（セル）、false なら1行の入力欄（ヘッダー） */
  multiline: boolean;
  /**
   * true なら入力モード（文字の入力で始めた編集）。矢印キーで確定して隣のセルへ移る。
   * false は編集モード（F2・ダブルクリック）で、矢印キーは編集欄の中の移動に使う。F2 で切り替わる
   */
  entryMode?: boolean;
  onChange: (value: string) => void;
  onCommit: (move: CommitMove) => void;
  onCancel: () => void;
  /** フォーカスが外れたとき（確定する） */
  onBlur: () => void;
}

/**
 * 大容量モードの表のセル・ヘッダーの編集欄（通常モードの EditableCell と同じキー操作）。
 * - Enter で確定して下へ、Shift+Enter で確定して上へ移る（セル内の改行は Alt+Enter）。Tab / Shift+Tab で確定して左右へ移る
 * - 入力モードでは矢印キーでも確定して隣へ移る。F2 で入力モードと編集モードを切り替える
 * - Esc でキャンセル。IME の変換中のキーは使わない
 * - Ctrl+Z などの修飾キーの組み合わせは処理も既定動作の抑止もしない（VSCode の Undo に委ねる）。
 *   Ctrl+S（macOS は Cmd）は入力中の値を確定してから、同じく VSCode の保存に委ねる
 * 入力中の値は表（LargeTable）が持つため、行がスクロールで表示範囲から外れても失われない
 */
export function LargeCellEditor({
  value,
  label,
  multiline,
  entryMode = false,
  onChange,
  onCommit,
  onCancel,
  onBlur,
}: LargeCellEditorProps) {
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [isEntryMode, setIsEntryMode] = useState(entryMode);

  useEffect(() => {
    const element = multiline ? textAreaRef.current : inputRef.current;
    if (element) {
      element.focus();
      const end = element.value.length;
      element.setSelectionRange(end, end);
    }
    // 表示されたとき（行が表示範囲に戻ったときを含む）だけフォーカスする
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 内容に合わせてテキストエリアの高さを広げる（最小は行の高さ）
  useLayoutEffect(() => {
    const element = textAreaRef.current;
    if (element) {
      element.style.height = "auto";
      element.style.height = `${String(element.scrollHeight)}px`;
    }
  }, [value]);

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement> | React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (isImeComposing(e)) {
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "s") {
      // 入力中の値を確定して（操作はすぐに送られる）、保存は VSCode に任せる。
      // 既定の動作も伝播も止めない（VSCode がキーを受け取って保存する）
      onCommit("stay");
    } else if (e.key === "Enter" && e.altKey) {
      // Alt+Enter: カーソル位置に改行を入れる。列名には改行を入れない
      e.preventDefault();
      if (multiline) {
        const textarea = e.currentTarget;
        textarea.setRangeText("\n", textarea.selectionStart ?? 0, textarea.selectionEnd ?? 0, "end");
        onChange(textarea.value);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (!multiline || e.ctrlKey || e.metaKey) {
        onCommit("stay");
      } else {
        onCommit(e.shiftKey ? "up" : "down");
      }
    } else if (e.key === "F2" && multiline) {
      e.preventDefault();
      setIsEntryMode((current) => !current);
    } else if (
      multiline &&
      isEntryMode &&
      !e.shiftKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      ENTRY_MODE_MOVES[e.key] !== undefined
    ) {
      e.preventDefault();
      onCommit(ENTRY_MODE_MOVES[e.key] ?? "stay");
    } else if (e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      onCommit(e.shiftKey ? "prev" : "next");
    } else if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    }
  };

  if (multiline) {
    return (
      <textarea
        ref={textAreaRef}
        aria-label={label}
        className={styles.cellEditor}
        value={value}
        rows={1}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={onBlur}
      />
    );
  }
  return (
    <input
      ref={inputRef}
      type="text"
      aria-label={label}
      className={styles.headerEditor}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={handleKeyDown}
      onBlur={onBlur}
    />
  );
}
