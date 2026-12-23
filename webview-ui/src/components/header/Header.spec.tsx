import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { Header } from "@/components/header/Header";
import { useAlignmentModeStore } from "@/stores/useAlignmentModeStore";

// useAlignmentModeStoreをモック
vi.mock("@/stores/useAlignmentModeStore");

// VSCode要素をモック
vi.mock("@vscode-elements/react-elements", () => ({
  VscodeCheckbox: ({
    children,
    label,
    ...props
  }: React.ComponentProps<"input"> & { label?: string }) => (
    <input type="checkbox" aria-label={label} {...props}>
      {children}
    </input>
  ),
  VscodeButton: ({
    children,
    secondary,
    ...props
  }: React.ComponentProps<"button"> & { secondary?: boolean }) => {
    const { secondary: _, ...buttonProps } = { secondary, ...props };
    return (
      <button {...buttonProps} {...(secondary ? { secondary: "true" } : {})}>
        {children}
      </button>
    );
  },
  VscodeIcon: ({ name, ...props }: React.ComponentProps<"span"> & { name: string }) => (
    <span data-icon={name} {...props}></span>
  ),
  VscodeLabel: ({ children, ...props }: React.ComponentProps<"label">) => (
    <label {...props}>{children}</label>
  ),
  VscodeSingleSelect: ({ children, ...props }: React.ComponentProps<"select">) => (
    <select {...props}>{children}</select>
  ),
  VscodeOption: ({ children, ...props }: React.ComponentProps<"option">) => (
    <option {...props}>{children}</option>
  ),
}));

describe("Header", () => {
  const mockProps = {
    isIgnoreHeaderRow: false,
    onUpdateIgnoreHeaderRow: vi.fn(),
    rowSize: "normal" as const,
    onUpdateRowSize: vi.fn(),
    onSearch: vi.fn(),
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    isEnabledUndo: true,
    isEnabledRedo: true,
    onClickApply: vi.fn(),
    showFilters: false,
    onToggleFilters: vi.fn(),
    onClearFilters: vi.fn(),
    hasActiveFilters: false,
    selectedColumnKey: null,
    currentAlignment: { vertical: "center", horizontal: "left" } as const,
    onAlignmentChange: vi.fn(),
  };

  const mockUseAlignmentModeStore = {
    isAlignmentModeEnabled: false,
    setAlignmentModeEnabled: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    // セレクター関数に対応したモック設定
    const mockStore = useAlignmentModeStore as unknown as {
      mockImplementation: (
        fn: (selector?: (state: typeof mockUseAlignmentModeStore) => unknown) => unknown
      ) => void;
    };
    mockStore.mockImplementation((selector) => {
      const store = mockUseAlignmentModeStore;
      return selector ? selector(store) : store;
    });
  });

  describe("並び替えモード切り替えボタン", () => {
    it("並び替えモード切り替えボタンが表示される", () => {
      render(<Header {...mockProps} />);

      const alignmentModeButton = screen.getByRole("button", { name: "toggle alignment mode" });
      expect(alignmentModeButton).toBeInTheDocument();
    });

    it("並び替えモードが無効の場合、ボタンはsecondaryスタイルになる", () => {
      mockUseAlignmentModeStore.isAlignmentModeEnabled = false;

      render(<Header {...mockProps} />);

      const alignmentModeButton = screen.getByRole("button", { name: "toggle alignment mode" });
      // secondaryプロパティが設定されている場合、DOM上では"true"という文字列値になる
      expect(alignmentModeButton).toHaveAttribute("secondary", "true");
    });

    it("並び替えモードが有効の場合、ボタンはprimaryスタイルになる", () => {
      mockUseAlignmentModeStore.isAlignmentModeEnabled = true;

      render(<Header {...mockProps} />);

      const alignmentModeButton = screen.getByRole("button", { name: "toggle alignment mode" });
      expect(alignmentModeButton).not.toHaveAttribute("secondary");
    });

    it("ボタンをクリックするとsetAlignmentModeEnabledが呼ばれる", () => {
      mockUseAlignmentModeStore.isAlignmentModeEnabled = false;

      render(<Header {...mockProps} />);

      const alignmentModeButton = screen.getByRole("button", { name: "toggle alignment mode" });
      fireEvent.click(alignmentModeButton);

      expect(mockUseAlignmentModeStore.setAlignmentModeEnabled).toHaveBeenCalledWith(true);
    });

    it("ボタンをクリックすると現在の状態の逆の値でsetAlignmentModeEnabledが呼ばれる", () => {
      mockUseAlignmentModeStore.isAlignmentModeEnabled = true;

      render(<Header {...mockProps} />);

      const alignmentModeButton = screen.getByRole("button", { name: "toggle alignment mode" });
      fireEvent.click(alignmentModeButton);

      expect(mockUseAlignmentModeStore.setAlignmentModeEnabled).toHaveBeenCalledWith(false);
    });
  });

  describe("CellAlignmentControls の表示条件", () => {
    it("並び替えモードが無効の場合、CellAlignmentControlsは表示されない", () => {
      mockUseAlignmentModeStore.isAlignmentModeEnabled = false;

      render(<Header {...mockProps} selectedColumnKey="col0" />);

      expect(screen.queryByText("縦:")).not.toBeInTheDocument();
      expect(screen.queryByText("横:")).not.toBeInTheDocument();
    });

    it("並び替えモードが有効でもselectedColumnKeyがnullの場合、CellAlignmentControlsは表示されない", () => {
      mockUseAlignmentModeStore.isAlignmentModeEnabled = true;

      render(<Header {...mockProps} selectedColumnKey={null} />);

      expect(screen.queryByText("縦:")).not.toBeInTheDocument();
      expect(screen.queryByText("横:")).not.toBeInTheDocument();
    });

    it("並び替えモードが有効かつselectedColumnKeyがある場合、CellAlignmentControlsが表示される", () => {
      mockUseAlignmentModeStore.isAlignmentModeEnabled = true;

      render(<Header {...mockProps} selectedColumnKey="col0" />);

      expect(screen.getByText("縦:")).toBeInTheDocument();
      expect(screen.getByText("横:")).toBeInTheDocument();
    });

    it("onAlignmentChangeがundefinedの場合、CellAlignmentControlsは表示されない", () => {
      mockUseAlignmentModeStore.isAlignmentModeEnabled = true;

      render(<Header {...mockProps} selectedColumnKey="col0" onAlignmentChange={undefined} />);

      expect(screen.queryByText("縦:")).not.toBeInTheDocument();
      expect(screen.queryByText("横:")).not.toBeInTheDocument();
    });

    it("currentAlignmentがundefinedの場合、CellAlignmentControlsは表示されない", () => {
      mockUseAlignmentModeStore.isAlignmentModeEnabled = true;

      render(<Header {...mockProps} selectedColumnKey="col0" currentAlignment={undefined} />);

      expect(screen.queryByText("縦:")).not.toBeInTheDocument();
      expect(screen.queryByText("横:")).not.toBeInTheDocument();
    });

    it("ヘッダーセル選択後に並び替えモードを有効にするとCellAlignmentControlsが表示される", () => {
      // 初期状態: 並び替えモード無効、ヘッダーセル選択済み
      mockUseAlignmentModeStore.isAlignmentModeEnabled = false;

      const { rerender } = render(<Header {...mockProps} selectedColumnKey="col0" />);

      // CellAlignmentControlsは表示されていない
      expect(screen.queryByText("縦:")).not.toBeInTheDocument();
      expect(screen.queryByText("横:")).not.toBeInTheDocument();

      // 並び替えモードを有効にする
      mockUseAlignmentModeStore.isAlignmentModeEnabled = true;

      // 再レンダリング
      rerender(<Header {...mockProps} selectedColumnKey="col0" />);

      // CellAlignmentControlsが表示される
      expect(screen.getByText("縦:")).toBeInTheDocument();
      expect(screen.getByText("横:")).toBeInTheDocument();
    });
  });

  describe("その他のボタンの動作", () => {
    it("検索ボタンをクリックするとonSearchが呼ばれる", () => {
      render(<Header {...mockProps} />);

      const searchButton = screen.getByRole("button", { name: "search" });
      fireEvent.click(searchButton);

      expect(mockProps.onSearch).toHaveBeenCalledOnce();
    });

    it("保存ボタンをクリックするとonClickApplyが呼ばれる", () => {
      render(<Header {...mockProps} />);

      const saveButton = screen.getByRole("button", { name: "save" });
      fireEvent.click(saveButton);

      expect(mockProps.onClickApply).toHaveBeenCalledOnce();
    });
  });

  describe("ボタンの説明", () => {
    const allHandlers = {
      hasActiveFilters: true,
      onInsertRow: vi.fn(),
      onDeleteRow: vi.fn(),
      isRowSelected: true,
      onInsertColumn: vi.fn(),
      onDeleteColumn: vi.fn(),
      isColumnSelected: true,
      onBulkEdit: vi.fn(),
      onClearSelection: vi.fn(),
      onCopy: vi.fn(),
      onPaste: vi.fn(),
      selectedCellsCount: 3,
    };

    const titleOf = (name: string) => screen.getByRole("button", { name }).getAttribute("title");

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it.each([
      ["undo", "元に戻す (Ctrl+Z)"],
      ["redo", "やり直す (Ctrl+Y)"],
      // 仕様変更: 行は選択の下に、複数選択では同じ数を追加し、削除はまとめて行う
      ["insert row", "行を追加（選択行の下に同じ行数。未選択なら末尾） (Ctrl+Shift+B)"],
      ["delete row", "選択した行をすべて削除 (Ctrl+Shift+D)"],
      ["insert column", "列を追加（選択列の左に同じ列数。未選択なら末尾） (Ctrl+Shift+L)"],
      ["delete column", "選択した列をすべて削除 (Ctrl+Shift+D)"],
      ["copy", "選択中の3セルをコピー (Ctrl+C)"],
      ["paste", "貼り付け (Ctrl+V)"],
      ["bulk edit", "選択中の3セルを一括編集"],
      ["clear selection", "選択を解除"],
      ["search", "検索 (Ctrl+F)"],
      ["toggle filters", "列のフィルターを表示・非表示 (Ctrl+Shift+H)"],
      ["clear filters", "すべてのフィルターを解除"],
      ["toggle alignment mode", "列の文字の配置を調整"],
      ["save", "保存 (Ctrl+S)"],
    ])("%s ボタンの title は「%s」", (name, title) => {
      vi.spyOn(navigator, "platform", "get").mockReturnValue("Win32");
      render(<Header {...mockProps} {...allHandlers} />);
      expect(titleOf(name)).toBe(title);
    });

    it("macOS ではショートカットを Cmd 表記にする", () => {
      vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
      render(<Header {...mockProps} {...allHandlers} />);
      expect(titleOf("undo")).toBe("元に戻す (Cmd+Z)");
      expect(titleOf("save")).toBe("保存 (Cmd+S)");
    });
  });

  describe("1行目をヘッダーにするチェック", () => {
    const checkbox = () => screen.getByRole("checkbox", { name: "1行目をヘッダーにする" });

    it("ヘッダー行を使う（既定）ときはチェック済みになる", () => {
      render(<Header {...mockProps} isIgnoreHeaderRow={false} />);
      expect(checkbox()).toBeChecked();
    });

    it("ヘッダー行を無視するときはチェックが外れる", () => {
      render(<Header {...mockProps} isIgnoreHeaderRow={true} />);
      expect(checkbox()).not.toBeChecked();
    });

    it("チェックを外すとヘッダー行を無視する指定になる", () => {
      render(<Header {...mockProps} isIgnoreHeaderRow={false} />);
      fireEvent.click(checkbox());
      expect(mockProps.onUpdateIgnoreHeaderRow).toHaveBeenCalledWith(true);
    });
  });

  it("行の高さは日本語で表示し、値は変えない", () => {
    render(<Header {...mockProps} />);
    const options = screen.getAllByRole<HTMLOptionElement>("option");
    expect(options.map((option) => [option.textContent, option.value])).toEqual([
      ["小", "small"],
      ["標準", "normal"],
      ["大", "large"],
      ["特大", "extra large"],
    ]);
  });
});
