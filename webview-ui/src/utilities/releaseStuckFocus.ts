/**
 * 表を開いたときに、隠れた別の webview に残っているフォーカスを VSCode の画面へ返す。
 *
 * タブを切り替えても webview を保持する設定（retainContextWhenHidden）では、表を操作した後に
 * クイックオープンなどで新しいタブを開くと、隠れた webview の中にフォーカスが残り、
 * どこかをクリックするまで VSCode にも表にもキー入力が届かなくなる。
 * フォーカスが VSCode の画面（エクスプローラーなど）にあるときは、呼んでも位置は変わらない
 */
export function releaseStuckFocus(workbench: Pick<Window, "focus"> | null = window.top): void {
  if (!document.hasFocus()) {
    workbench?.focus();
  }
}
