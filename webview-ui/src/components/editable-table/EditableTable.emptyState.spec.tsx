import { fireEvent, render, screen } from "@testing-library/react";
import React, { FC, useState } from "react";
import { EditableTable } from "./EditableTable";

/**
 * 表に表示する行がないときの案内
 */

type HeaderProps = {
  onUndo: () => void;
  onToggleFilters: () => void;
  onUpdateIgnoreHeaderRow: (ignore: boolean) => void;
};

vi.mock("@vscode-elements/react-elements", () => ({
  VscodeDivider: () => null,
  VscodeButton: ({ children, ...props }: React.ComponentProps<"button">) => (
    <button {...props}>{children}</button>
  ),
}));
vi.mock("../header/Header", () => ({
  Header: (p: HeaderProps) => (
    <div>
      <button onClick={p.onUndo}>元に戻す</button>
      <button onClick={p.onToggleFilters}>フィルター切替</button>
      <button onClick={() => p.onUpdateIgnoreHeaderRow(true)}>ヘッダー行を使わない</button>
    </div>
  ),
}));
vi.mock("../common/PortalManager", () => ({
  PortalManager: () => null,
}));

// jsdom では要素の大きさが 0 になり仮想スクロールが行を描画しないため、大きさを与える
for (const [name, value] of [
  ["offsetHeight", 600],
  ["offsetWidth", 800],
  ["clientHeight", 600],
  ["clientWidth", 800],
  ["scrollTo", () => {}],
] as const) {
  Object.defineProperty(HTMLElement.prototype, name, { configurable: true, value });
}

const written = vi.fn();

const Stateful: FC<{ initial: string[][]; isLoading?: boolean }> = ({ initial, isLoading }) => {
  const [csvArray, setCSVArray] = useState(initial);
  return (
    <EditableTable
      csvArray={csvArray}
      theme="light"
      isLoading={isLoading}
      setCSVArray={(csv) => {
        written(csv);
        setCSVArray(csv);
      }}
      onApply={vi.fn()}
    />
  );
};

const emptyFileMessage = () => screen.queryByText("このファイルは空です");
const noRowsMessage = () => screen.queryByText("データ行がありません");
const noMatchMessage = () => screen.queryByText("条件に一致する行がありません");
const createButton = () => screen.queryByRole("button", { name: "表を作成" });

describe("EditableTable 表示する行がないときの案内", () => {
  beforeEach(() => {
    written.mockClear();
  });

  it("空ファイルでは、空であることと表を作成する操作を出す", () => {
    render(<Stateful initial={[]} />);
    expect(emptyFileMessage()).toBeInTheDocument();
    expect(createButton()).toBeInTheDocument();
    expect(noRowsMessage()).not.toBeInTheDocument();
  });

  it("読み込みが終わるまでは案内を出さない", () => {
    render(<Stateful initial={[]} isLoading />);
    expect(emptyFileMessage()).not.toBeInTheDocument();
    expect(createButton()).not.toBeInTheDocument();
  });

  it("表を作成すると、ヘッダー行を含む3行3列の空の表になる", () => {
    render(<Stateful initial={[]} />);
    fireEvent.click(createButton()!);
    expect(written).toHaveBeenLastCalledWith([
      ["", "", ""],
      ["", "", ""],
      ["", "", ""],
    ]);
    expect(emptyFileMessage()).not.toBeInTheDocument();
    expect(screen.getAllByRole("gridcell")).toHaveLength(2 * (1 + 3));
  });

  it("ヘッダー行を使わない設定でも、作成した表は1行目がヘッダーになる", () => {
    render(<Stateful initial={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "ヘッダー行を使わない" }));
    fireEvent.click(createButton()!);
    expect(screen.getAllByRole("gridcell")).toHaveLength(2 * (1 + 3));
  });

  it("作成は1回の元に戻すで取り消せる", () => {
    render(<Stateful initial={[]} />);
    fireEvent.click(createButton()!);
    fireEvent.click(screen.getByRole("button", { name: "元に戻す" }));
    expect(written).toHaveBeenLastCalledWith([]);
    expect(emptyFileMessage()).toBeInTheDocument();
  });

  it("ヘッダーだけのファイルでは、データ行がないことを出す", () => {
    render(<Stateful initial={[["name", "fruit"]]} />);
    expect(noRowsMessage()).toBeInTheDocument();
    expect(emptyFileMessage()).not.toBeInTheDocument();
    expect(noMatchMessage()).not.toBeInTheDocument();
  });

  it("フィルターの結果が0件なら、一致する行がないことを出す", () => {
    render(
      <Stateful
        initial={[
          ["name", "fruit"],
          ["1", "apple"],
        ]}
      />
    );
    expect(noMatchMessage()).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "フィルター切替" }));
    fireEvent.change(screen.getAllByPlaceholderText("フィルター...")[0], {
      target: { value: "zzz" },
    });
    expect(noMatchMessage()).toBeInTheDocument();
    expect(noRowsMessage()).not.toBeInTheDocument();
  });

  it("行が表示されている間は案内を出さない", () => {
    render(
      <Stateful
        initial={[
          ["name", "fruit"],
          ["1", "apple"],
        ]}
      />
    );
    expect(emptyFileMessage()).not.toBeInTheDocument();
    expect(noRowsMessage()).not.toBeInTheDocument();
    expect(noMatchMessage()).not.toBeInTheDocument();
  });
});
