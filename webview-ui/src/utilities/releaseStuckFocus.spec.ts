import { afterEach, describe, expect, it, vi } from "vitest";
import { releaseStuckFocus } from "./releaseStuckFocus";

describe("releaseStuckFocus", () => {
  afterEach(() => vi.restoreAllMocks());

  const setup = (hasFocus: boolean) => {
    vi.spyOn(document, "hasFocus").mockReturnValue(hasFocus);
    return { focus: vi.fn() };
  };

  it("この webview にフォーカスが無ければ、VSCode の画面へフォーカスを返す", () => {
    const workbench = setup(false);
    releaseStuckFocus(workbench);
    expect(workbench.focus).toHaveBeenCalledOnce();
  });

  it("この webview にフォーカスがあれば何もしない", () => {
    const workbench = setup(true);
    releaseStuckFocus(workbench);
    expect(workbench.focus).not.toHaveBeenCalled();
  });
});
