/** 表のセル・ヘッダーの入力欄に付ける属性 */
export const TABLE_EDITOR_ATTRIBUTE = "data-table-editor";

/**
 * セルやヘッダーの入力欄にフォーカスがあれば、外して入力中の値を確定する。
 * 確定は入力欄の onBlur が行い、blur() の呼び出し中に同期的に反映される。
 */
export const commitActiveEdit = (): void => {
  const active = document.activeElement;
  if (active instanceof HTMLElement && active.hasAttribute(TABLE_EDITOR_ATTRIBUTE)) {
    active.blur();
  }
};
