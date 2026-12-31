import { render, screen } from "@testing-library/react";
import { HeaderCelContextMenu } from "@/components/header/HeaderCelContextMenu";
import { RowContextMenu } from "./RowContextMenu";

// jsdom では vscode-context-menu を描画できないため、項目を一覧にして描く
vi.mock("@vscode-elements/react-elements", () => ({
  VscodeContextMenu: ({
    data,
  }: {
    data: Array<{ label: string; keybinding: string; value: string; separator?: boolean }>;
  }) => (
    <ul>
      {data
        .filter((item) => !item.separator)
        .map((item) => (
          <li key={item.value}>{`${item.value}:${item.label}:${item.keybinding}`}</li>
        ))}
    </ul>
  ),
}));

const props = {
  isContextMenuOpen: true,
  menuRef: { current: null },
  contextMenuProps: { itemIdx: 0, top: 0, left: 0 },
  onSelect: vi.fn(),
  onClose: vi.fn(),
};

const clipboardItems = [
  "cut:切り取り:Ctrl+X",
  "copy:コピー:Ctrl+C",
  "paste:貼り付け:Ctrl+V",
  "clear:値をクリア:Delete",
];

// 区切り線は項目として数えない
const renderedItems = () => screen.getAllByRole("listitem").map((item) => item.textContent);

describe("右クリックメニューの項目", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("行のメニューは日本語で、ショートカットは Ctrl 表記", () => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("Win32");
    render(<RowContextMenu {...props} />);
    expect(renderedItems()).toEqual([
      ...clipboardItems,
      "deleteRow:行を削除:Ctrl+Shift+D",
      "insertRowAbove:上に行を挿入:Ctrl+Shift+I",
      "insertRowBelow:下に行を挿入:Ctrl+Shift+B",
    ]);
  });

  it("列のメニューは日本語で、ショートカットは Ctrl 表記", () => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("Win32");
    render(<HeaderCelContextMenu {...props} />);
    expect(renderedItems()).toEqual([
      ...clipboardItems,
      "deleteHeaderCel:列を削除:Ctrl+Shift+D",
      "insertHeaderCelLeft:左に列を挿入:Ctrl+Shift+L",
      "insertHeaderCelRight:右に列を挿入:Ctrl+Shift+R",
    ]);
  });

  it("複数の行を選択している場合は件数を出す", () => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("Win32");
    render(<RowContextMenu {...props} count={3} />);
    expect(renderedItems()).toEqual([
      ...clipboardItems,
      "deleteRow:3行を削除:Ctrl+Shift+D",
      "insertRowAbove:上に3行を挿入:Ctrl+Shift+I",
      "insertRowBelow:下に3行を挿入:Ctrl+Shift+B",
    ]);
  });

  it("複数の列を選択している場合は件数を出す", () => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("Win32");
    render(<HeaderCelContextMenu {...props} count={2} />);
    expect(renderedItems()).toEqual([
      ...clipboardItems,
      "deleteHeaderCel:2列を削除:Ctrl+Shift+D",
      "insertHeaderCelLeft:左に2列を挿入:Ctrl+Shift+L",
      "insertHeaderCelRight:右に2列を挿入:Ctrl+Shift+R",
    ]);
  });

  it("macOS ではショートカットを Cmd 表記にする", () => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
    render(<RowContextMenu {...props} />);
    expect(renderedItems().slice(0, 5)).toEqual([
      "cut:切り取り:Cmd+X",
      "copy:コピー:Cmd+C",
      "paste:貼り付け:Cmd+V",
      "clear:値をクリア:Delete",
      "deleteRow:行を削除:Cmd+Shift+D",
    ]);
  });

  it("セルから開いた行のメニューには、列の操作も出す", () => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("Win32");
    render(<RowContextMenu {...props} columnCount={2} />);
    expect(renderedItems().slice(-3)).toEqual([
      "insertColLeft:左に2列を挿入:Ctrl+Shift+L",
      "insertColRight:右に2列を挿入:Ctrl+Shift+R",
      "deleteCol:2列を削除:",
    ]);
  });
});
