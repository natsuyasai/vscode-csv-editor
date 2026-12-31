import { fireEvent, render, screen } from "@testing-library/react";
import { FilterInput } from "./FilterInput";

const setup = (value: string) => {
  const setFilterValue = vi.fn();
  render(
    <FilterInput
      ariaLabel="列「name」のフィルター"
      column={{ getFilterValue: () => value, setFilterValue }}
    />
  );
  return { setFilterValue, input: screen.getByRole("textbox", { name: "列「name」のフィルター" }) };
};

describe("FilterInput", () => {
  test("入力するとフィルターの条件を変える", () => {
    const { input, setFilterValue } = setup("");
    fireEvent.change(input, { target: { value: "abc" } });
    expect(setFilterValue).toHaveBeenCalledWith("abc");
  });

  test("Escape で入力した条件を消す（ほかの Escape の処理へは伝えない）", () => {
    const { input, setFilterValue } = setup("abc");
    const notPrevented = fireEvent.keyDown(input, { key: "Escape" });
    expect(setFilterValue).toHaveBeenCalledWith("");
    expect(notPrevented).toBe(false);
  });

  test("条件が空のときの Escape は何もしない", () => {
    const { input, setFilterValue } = setup("");
    const notPrevented = fireEvent.keyDown(input, { key: "Escape" });
    expect(setFilterValue).not.toHaveBeenCalled();
    expect(notPrevented).toBe(true);
  });

  test("IME の変換中の Escape では消さない", () => {
    const { input, setFilterValue } = setup("abc");
    fireEvent.keyDown(input, { key: "Escape", isComposing: true });
    expect(setFilterValue).not.toHaveBeenCalled();
  });
});
