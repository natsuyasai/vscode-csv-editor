import { isEditableEventTarget } from "./keyboardTarget";

export interface NativeTextShortcutsOptions {
  /** 文字の Undo / Redo も処理するか（大容量モードの Undo / Redo は VSCode の履歴に任せる） */
  undoRedo: boolean;
}

const textCommandOf = (event: KeyboardEvent): "undo" | "redo" | null => {
  switch (event.key.toLowerCase()) {
    case "z":
      return event.shiftKey ? "redo" : "undo";
    case "y":
      return event.shiftKey ? null : "redo";
    default:
      return null;
  }
};

/**
 * 入力欄の全選択と、文字の Undo / Redo を webview の中で実行する。戻り値は解除する関数。
 *
 * VSCode は webview で押されたショートカットを preventDefault に関係なく自分でも実行する。
 * 表の Undo や全選択と二重に働かないよう、package.json の keybindings でこれらのキーを
 * 何もしないコマンドに置き換えているため、入力欄での標準の動作もここで行う。
 * 入力欄の外の Ctrl/Cmd+A は、画面の文字が選択されないよう既定の動作だけを止める（表の全選択は表が行う）
 */
export function installNativeTextShortcuts(
  target: Window,
  { undoRedo }: NativeTextShortcutsOptions
): () => void {
  const handleKeyDown = (event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.isComposing) {
      return;
    }
    const isEditable = isEditableEventTarget(event);
    if (event.key.toLowerCase() === "a" && !event.shiftKey) {
      event.preventDefault();
      const origin = event.composedPath()[0];
      if (origin instanceof HTMLInputElement || origin instanceof HTMLTextAreaElement) {
        origin.select();
      }
      return;
    }
    const command = textCommandOf(event);
    if (undoRedo && isEditable && command !== null) {
      event.preventDefault();
      // 入力欄の変更履歴を操作する標準の手段は execCommand しかない
      document.execCommand(command);
    }
  };
  target.addEventListener("keydown", handleKeyDown);
  return () => target.removeEventListener("keydown", handleKeyDown);
}
