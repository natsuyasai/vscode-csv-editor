import { fireEvent, render, screen } from "@testing-library/react";
import { LargeCellEditor } from "./LargeCellEditor";

const setup = (multiline: boolean) => {
  const handlers = {
    onChange: vi.fn(),
    onCommit: vi.fn(),
    onCancel: vi.fn(),
    onBlur: vi.fn(),
  };
  render(<LargeCellEditor value="ab" label="セルを編集" multiline={multiline} {...handlers} />);
  return { ...handlers, editor: screen.getByRole<HTMLTextAreaElement>("textbox") };
};

describe("LargeCellEditor", () => {
  test("Alt+Enter はカーソル位置に改行を入れ、確定しない（通常モードと同じ）", () => {
    const { editor, onChange, onCommit } = setup(true);
    editor.setSelectionRange(1, 1);

    const notPrevented = fireEvent.keyDown(editor, { key: "Enter", altKey: true });

    expect(notPrevented).toBe(false);
    expect(onChange).toHaveBeenCalledWith("a\nb");
    expect(onCommit).not.toHaveBeenCalled();
  });

  test("1行の入力欄（列名）では Alt+Enter で改行を入れない", () => {
    const { editor, onChange, onCommit } = setup(false);

    fireEvent.keyDown(editor, { key: "Enter", altKey: true });

    expect(onChange).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  test("Enter は確定して下へ移る", () => {
    const { editor, onCommit } = setup(true);
    fireEvent.keyDown(editor, { key: "Enter" });
    expect(onCommit).toHaveBeenCalledWith("down");
  });
});
