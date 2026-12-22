/** 文字を入力する欄か（表のキー操作は、編集欄・入力欄からのキーを処理しない） */
export const isTextEntry = (target: EventTarget) =>
  target instanceof HTMLElement && (target.tagName === "TEXTAREA" || target.tagName === "INPUT");
