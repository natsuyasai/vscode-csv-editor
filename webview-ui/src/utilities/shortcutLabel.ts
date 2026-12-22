/** macOS（iPadOS を含む）かどうか。修飾キーの表記を Cmd にする判定に使う */
export function isMacPlatform(platform: string = navigator.platform): boolean {
  return /^(Mac|iPhone|iPad|iPod)/.test(platform);
}

/** "Mod+Shift+D" 形式のショートカットを、実行環境の表記（Ctrl / Cmd）にする */
export function formatShortcut(shortcut: string, isMac: boolean = isMacPlatform()): string {
  return shortcut.replace("Mod", isMac ? "Cmd" : "Ctrl");
}
