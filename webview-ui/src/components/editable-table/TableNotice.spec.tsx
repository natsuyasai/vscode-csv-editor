import { fireEvent, render, screen } from "@testing-library/react";
import { TableNotice } from "./TableNotice";

describe("TableNotice", () => {
  it("案内文を出し、操作がなければボタンは出さない", () => {
    render(<TableNotice message="データ行がありません" />);
    expect(screen.getByRole("status")).toHaveTextContent("データ行がありません");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("操作があればボタンを出し、押すと呼び出す", () => {
    const onAction = vi.fn();
    render(
      <TableNotice message="このファイルは空です" actionLabel="表を作成" onAction={onAction} />
    );
    fireEvent.click(screen.getByRole("button", { name: "表を作成" }));
    expect(onAction).toHaveBeenCalledOnce();
  });
});
