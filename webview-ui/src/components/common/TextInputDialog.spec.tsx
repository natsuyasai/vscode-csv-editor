import { fireEvent, render, screen } from "@testing-library/react";
import { TextInputDialog } from "./TextInputDialog";

const setup = () => {
  const onApply = vi.fn();
  const onCancel = vi.fn();
  render(
    <TextInputDialog
      title="選択中のセルを一括編集"
      label="設定する値"
      onApply={onApply}
      onCancel={onCancel}
    />
  );
  const input = screen.getByRole<HTMLInputElement>("textbox", { name: "設定する値" });
  return { input, onApply, onCancel };
};
const button = (name: string) => screen.getByRole("button", { name });

describe("TextInputDialog", () => {
  it("タイトルを名前に持つモーダルダイアログで、開くと入力欄にフォーカスする", () => {
    const { input } = setup();

    const dialog = screen.getByRole("dialog", { name: "選択中のセルを一括編集" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(document.activeElement).toBe(input);
  });

  it("適用ボタンとEnterは、入力した値で適用する", () => {
    const { input, onApply, onCancel } = setup();
    fireEvent.change(input, { target: { value: "abc" } });

    fireEvent.click(button("適用"));
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onApply.mock.calls).toEqual([["abc"], ["abc"]]);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("キャンセルボタンとEscapeは、適用せずに閉じる", () => {
    const { input, onApply, onCancel } = setup();

    fireEvent.click(button("キャンセル"));
    fireEvent.keyDown(input, { key: "Escape" });

    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onApply).not.toHaveBeenCalled();
  });

  it("IME変換中のEnterとEscapeは無視する", () => {
    const { input, onApply, onCancel } = setup();

    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
    fireEvent.keyDown(input, { key: "Escape", isComposing: true });

    expect(onApply).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("ダイアログの外側を押してもフォーカスは移らない", () => {
    setup();
    const overlay = screen.getByRole("dialog").parentElement!;

    expect(fireEvent.mouseDown(overlay)).toBe(false);
    expect(fireEvent.mouseDown(screen.getByRole("textbox"))).toBe(true);
  });

  it("Tabのフォーカス移動はダイアログの中で一周する", () => {
    const { input } = setup();
    const apply = button("キャンセル");

    apply.focus();
    fireEvent.keyDown(apply, { key: "Tab" });
    expect(document.activeElement).toBe(input);

    fireEvent.keyDown(input, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(apply);
  });

  it("キー操作は表のショートカットに伝えず、保存(Ctrl+S)だけは伝える", () => {
    const keys: string[] = [];
    const record = (e: KeyboardEvent) => keys.push(e.key);
    document.addEventListener("keydown", record);
    const { input } = setup();

    fireEvent.keyDown(input, { key: "z", ctrlKey: true });
    fireEvent.keyDown(input, { key: "Escape" });
    fireEvent.keyDown(input, { key: "s", ctrlKey: true });

    expect(keys).toEqual(["s"]);
    document.removeEventListener("keydown", record);
  });
});
