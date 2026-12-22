import { isEditableEventTarget, isOutsideTableNavigation } from "@/utilities/keyboardTarget";

/** element を body に置き、origin からの keydown を document で受けて判定する */
const judge = (
  element: Element,
  origin: EventTarget,
  predicate: (event: KeyboardEvent) => boolean
) => {
  let result: boolean | null = null;
  const listener = (event: KeyboardEvent) => {
    result = predicate(event);
  };
  document.addEventListener("keydown", listener);
  document.body.appendChild(element);
  origin.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, composed: true })
  );
  document.removeEventListener("keydown", listener);
  element.remove();
  return result;
};

/** VSCode Elements の入力欄のように、Shadow DOM 内の input を持つ要素 */
const shadowInputHost = (tagName: string) => {
  const host = document.createElement(tagName);
  const input = document.createElement("input");
  host.attachShadow({ mode: "open" }).appendChild(input);
  return { host, input };
};

const withChild = (tagName: string, attributes: Record<string, string> = {}) => {
  const parent = document.createElement(tagName);
  Object.entries(attributes).forEach(([name, value]) => parent.setAttribute(name, value));
  const child = document.createElement("button");
  parent.appendChild(child);
  return { parent, child };
};

describe("isEditableEventTarget", () => {
  it("Shadow DOM 内の input からのイベントは編集中とみなす", () => {
    const { host, input } = shadowInputHost("vscode-textfield");
    expect(judge(host, input, isEditableEventTarget)).toBe(true);
  });

  it("ボタンからのイベントは編集中とみなさない", () => {
    const { parent, child } = withChild("div");
    expect(judge(parent, child, isEditableEventTarget)).toBe(false);
  });
});

describe("isOutsideTableNavigation", () => {
  it("Shadow DOM 内の input からのイベントは表の移動の対象外", () => {
    const { host, input } = shadowInputHost("vscode-textfield");
    expect(judge(host, input, isOutsideTableNavigation)).toBe(true);
  });

  it.each(["vscode-single-select", "vscode-multi-select", "vscode-context-menu"])(
    "%s の中からのイベントは表の移動の対象外",
    (tagName) => {
      const { parent, child } = withChild(tagName);
      expect(judge(parent, child, isOutsideTableNavigation)).toBe(true);
    }
  );

  it.each(["search", "dialog", "alertdialog", "toolbar", "menu", "listbox", "combobox"])(
    "role=%s の中からのイベントは表の移動の対象外",
    (role) => {
      const { parent, child } = withChild("div", { role });
      expect(judge(parent, child, isOutsideTableNavigation)).toBe(true);
    }
  );

  it("表のセルからのイベントは表の移動の対象", () => {
    const { parent, child } = withChild("div", { role: "button" });
    expect(judge(parent, child, isOutsideTableNavigation)).toBe(false);
  });

  it("body からのイベントは表の移動の対象", () => {
    const element = document.createElement("div");
    expect(judge(element, document.body, isOutsideTableNavigation)).toBe(false);
  });
});
