import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installNativeTextShortcuts } from "./nativeTextShortcuts";

describe("installNativeTextShortcuts", () => {
  const execCommand = vi.fn(() => true);
  let uninstall: () => void;

  const press = (target: Element, key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent("keydown", {
      key,
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
      composed: true,
      ...init,
    });
    target.dispatchEvent(event);
    return event;
  };
  const append = <T extends Element>(element: T): T => {
    document.body.appendChild(element);
    return element;
  };

  beforeEach(() => {
    Object.defineProperty(document, "execCommand", { value: execCommand, configurable: true });
    uninstall = installNativeTextShortcuts(window, { undoRedo: true });
  });
  afterEach(() => {
    uninstall();
    execCommand.mockClear();
    document.body.replaceChildren();
  });

  it.each([
    ["z", {}, "undo"],
    ["Z", { shiftKey: true }, "redo"],
    ["y", {}, "redo"],
    ["z", { ctrlKey: false, metaKey: true }, "undo"],
  ])("入力欄の %s %o は文字の %s を実行する", (key, init, command) => {
    const event = press(append(document.createElement("textarea")), key, init);
    expect(execCommand).toHaveBeenCalledExactlyOnceWith(command);
    expect(event.defaultPrevented).toBe(true);
  });

  it("入力欄の Ctrl+A は入力欄の文字だけを全選択する", () => {
    const input = append(document.createElement("input"));
    input.value = "abc";
    press(input, "a");
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 3]);
  });

  it("Shadow DOM の中の入力欄でも働く", () => {
    const host = append(document.createElement("div"));
    const input = document.createElement("input");
    input.value = "abc";
    host.attachShadow({ mode: "open" }).appendChild(input);
    press(input, "a");
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 3]);
  });

  it("入力欄の外では画面の文字を全選択させず、Undo は表に任せる", () => {
    const cell = append(document.createElement("div"));
    expect(press(cell, "a").defaultPrevented).toBe(true);
    press(cell, "z");
    expect(execCommand).not.toHaveBeenCalled();
  });

  it("undoRedo を指定しなければ Undo / Redo は処理しない（VSCode に任せる）", () => {
    uninstall();
    uninstall = installNativeTextShortcuts(window, { undoRedo: false });
    const event = press(append(document.createElement("textarea")), "z");
    expect(execCommand).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it("Alt を伴うキーは処理しない", () => {
    const event = press(append(document.createElement("textarea")), "a", { altKey: true });
    expect(event.defaultPrevented).toBe(false);
  });
});
