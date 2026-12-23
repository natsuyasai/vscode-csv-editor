import { render, screen } from "@testing-library/react";
import { StatusBar, StatusBarProps } from "./StatusBar";

const rows = [
  { col0: "apple", col1: "100" },
  { col0: "banana", col1: "250" },
  { col0: "cherry", col1: "1,000" },
];

const renderBar = (props: Partial<StatusBarProps> = {}) =>
  render(
    <StatusBar
      rows={rows}
      totalRowCount={3}
      columnCount={2}
      isFiltering={false}
      selection={null}
      {...props}
    />
  );

const statusBar = () => screen.getByRole("group", { name: "ステータスバー" });

describe("StatusBar", () => {
  it("行数と列数を出す", () => {
    renderBar();
    expect(statusBar()).toHaveTextContent("3 行 × 2 列");
    expect(statusBar()).not.toHaveTextContent("選択");
  });

  it("フィルター中は表示中の行数と全体の行数を出す", () => {
    renderBar({ rows: rows.slice(0, 1), isFiltering: true });
    expect(statusBar()).toHaveTextContent("1 / 3 行 × 2 列");
  });

  it("複数セルを選択すると、セル数と数値の個数・合計・平均を出す", () => {
    renderBar({ selection: { startRow: 0, endRow: 2, startCol: 0, endCol: 1 } });
    expect(statusBar()).toHaveTextContent("選択: 6 セル");
    expect(statusBar()).toHaveTextContent("数値の個数: 3");
    expect(statusBar()).toHaveTextContent("合計: 1,350");
    expect(statusBar()).toHaveTextContent("平均: 450");
  });

  it("数値がない選択では、セル数だけを出す", () => {
    renderBar({ selection: { startRow: 0, endRow: 1, startCol: 0, endCol: 0 } });
    expect(statusBar()).toHaveTextContent("選択: 2 セル");
    expect(statusBar()).not.toHaveTextContent("合計");
  });

  it("1セルの選択では選択の情報を出さない", () => {
    renderBar({ selection: { startRow: 0, endRow: 0, startCol: 1, endCol: 1 } });
    expect(statusBar()).not.toHaveTextContent("選択");
  });
});
