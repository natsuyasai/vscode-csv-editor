import { render, screen } from "@testing-library/react";
import { LargeStatusBar } from "./LargeStatusBar";

const statusBar = () => screen.getByRole("group", { name: "ステータスバー" });

describe("LargeStatusBar", () => {
  test("行数と列数を表示し、1セル以下の選択は出さない", () => {
    render(
      <LargeStatusBar rowCount={5000} columnCount={3} viewApplied={false} selectedCellCount={1} />
    );
    expect(statusBar()).toHaveTextContent("5000 行 × 3 列");
    expect(statusBar()).not.toHaveTextContent("選択");
    expect(statusBar()).not.toHaveTextContent("表示");
  });

  test("ソート・フィルタを適用中は表示している行数であることを示す", () => {
    render(<LargeStatusBar rowCount={12} columnCount={3} viewApplied selectedCellCount={0} />);
    expect(statusBar()).toHaveTextContent("表示 12 行 × 3 列");
  });

  test("複数のセルを選択しているときはセル数を桁区切りで表示し、合計・平均は出さない", () => {
    render(
      <LargeStatusBar
        rowCount={5000}
        columnCount={3}
        viewApplied={false}
        selectedCellCount={15000}
      />
    );
    expect(statusBar()).toHaveTextContent("選択: 15,000 セル");
    expect(statusBar()).not.toHaveTextContent("合計");
    expect(statusBar()).not.toHaveTextContent("平均");
  });
});
