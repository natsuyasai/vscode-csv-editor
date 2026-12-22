const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/** 矢印キーなどを自分で使う部品。中からのキー操作では表を動かさない */
const NAVIGATION_OWNER_TAGS = new Set([
  "VSCODE-SINGLE-SELECT",
  "VSCODE-MULTI-SELECT",
  "VSCODE-CONTEXT-MENU",
]);
const NAVIGATION_OWNER_ROLES = new Set([
  "alertdialog",
  "combobox",
  "dialog",
  "listbox",
  "menu",
  "search",
  "toolbar",
]);

function isEditableElement(element: Element): boolean {
  if (EDITABLE_TAGS.has(element.tagName)) {
    return true;
  }
  // VSCode Elements の入力系カスタム要素（Shadow DOM 内の input がホスト要素に再ターゲットされる）
  if (element.tagName.toLowerCase().startsWith("vscode-text")) {
    return true;
  }
  const editable = element.closest("[contenteditable]")?.getAttribute("contenteditable");
  return editable !== null && editable !== undefined && editable.toLowerCase() !== "false";
}

/** input / textarea / select / contenteditable（Shadow DOM 内を含む）からのイベントか */
export function isEditableEventTarget(event: Event): boolean {
  const origin = event.composedPath()[0] ?? event.target;
  return origin instanceof Element && isEditableElement(origin);
}

/** 入力欄・選択系・ダイアログ・検索欄・ツールバーの中からのイベントか（表の移動キーを働かせない） */
export function isOutsideTableNavigation(event: Event): boolean {
  if (isEditableEventTarget(event)) {
    return true;
  }
  return event
    .composedPath()
    .some(
      (node) =>
        node instanceof Element &&
        (NAVIGATION_OWNER_TAGS.has(node.tagName) ||
          NAVIGATION_OWNER_ROLES.has(node.getAttribute("role") ?? ""))
    );
}

/** フォーカスが検索欄（role="search"）の中にあるか */
export function isFocusInSearch(): boolean {
  return Boolean(document.activeElement?.closest('[role="search"]'));
}
