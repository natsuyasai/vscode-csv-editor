import { CellContext } from "@tanstack/react-table";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { EditableTableFeatures } from "@/components/editable-table/tableFeatures";
import { RowData } from "@/components/editable-table/types";
import { EditableCell } from "@/components/table-cell/EditableCell";

// モックのpropsを作成するヘルパー関数
const createMockProps = (
  overrides?: Partial<CellContext<EditableTableFeatures, RowData, unknown>>
): CellContext<EditableTableFeatures, RowData, unknown> => ({
  getValue: (() => "test value") as never,
  row: { index: 0 } as never,
  column: { id: "col0" } as never,
  table: {
    options: {
      meta: {
        updateData: vi.fn(),
        isCellSelected: () => false,
        handleCellMouseDown: vi.fn(),
        handleCellMouseEnter: vi.fn(),
        handleCellMouseUp: vi.fn(),
        clearSelection: vi.fn(),
        setFocusedCell: vi.fn(),
      },
    },
    getRowModel: () => ({
      rows: [{ index: 0 }, { index: 1 }, { index: 2 }],
    }),
  } as never,
  cell: {} as never,
  renderValue: () => "test value" as never,
  ...overrides,
});

describe("EditableCell", () => {
  it("should render cell value", () => {
    const props = createMockProps({ getValue: (() => "Hello") as never });
    render(<EditableCell {...props} />);

    expect(screen.getByText("Hello")).toBeInTheDocument();
  });

  it("should enter edit mode on double click", async () => {
    const user = userEvent.setup();
    const props = createMockProps();
    render(<EditableCell {...props} />);

    const cell = screen.getByRole("button");
    await user.dblClick(cell);

    // textareaが表示されることを確認
    await waitFor(() => {
      const textarea = screen.getByRole("textbox");
      expect(textarea).toBeInTheDocument();
    });
  });

  // 仕様変更: Enter は表計算ソフトと同じく下への移動に使う（移動は表のキー操作が扱う）
  it("Enter では編集を始めず、キーの標準の動作も止めない", async () => {
    const user = userEvent.setup();
    const props = createMockProps();
    render(<EditableCell {...props} />);

    const cell = screen.getByRole("button");
    cell.focus();
    await user.keyboard("{Enter}");

    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("should enter edit mode on Space key", async () => {
    const user = userEvent.setup();
    const props = createMockProps();
    render(<EditableCell {...props} />);

    const cell = screen.getByRole("button");
    cell.focus();
    await user.keyboard(" ");

    await waitFor(() => {
      expect(screen.getByRole("textbox")).toBeInTheDocument();
    });
  });

  it("should clear cell on Delete key without entering edit mode", async () => {
    const user = userEvent.setup();
    const mockUpdateData = vi.fn();
    const props = createMockProps({
      table: {
        options: {
          meta: {
            updateData: mockUpdateData,
            isCellSelected: () => false,
            handleCellMouseDown: vi.fn(),
            handleCellMouseEnter: vi.fn(),
            handleCellMouseUp: vi.fn(),
            clearSelection: vi.fn(),
            setFocusedCell: vi.fn(),
          },
        },
        getRowModel: () => ({
          rows: [{ index: 0 }, { index: 1 }, { index: 2 }],
        }),
      } as never,
    });

    render(<EditableCell {...props} />);

    const cell = screen.getByRole("button");
    cell.focus();
    await user.keyboard("{Delete}");

    expect(mockUpdateData).toHaveBeenCalledWith(0, "col0", "");
    // 編集モードには入らない
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("should clear cell and enter edit mode on Backspace key", async () => {
    const user = userEvent.setup();
    const props = createMockProps();
    render(<EditableCell {...props} />);

    const cell = screen.getByRole("button");
    cell.focus();
    await user.keyboard("{Backspace}");

    await waitFor(() => {
      const textarea = screen.getByRole("textbox");
      expect(textarea).toBeInTheDocument();
      expect(textarea).toHaveValue("");
    });
  });

  it("should clear cell and enter edit mode on character input", async () => {
    const user = userEvent.setup();
    const props = createMockProps();
    render(<EditableCell {...props} />);

    const cell = screen.getByRole("button");
    cell.focus();
    await user.keyboard("a");

    await waitFor(() => {
      const textarea = screen.getByRole("textbox");
      expect(textarea).toBeInTheDocument();
      expect(textarea).toHaveValue("a");
    });
  });

  it("should save value on blur", async () => {
    const user = userEvent.setup();
    const mockUpdateData = vi.fn();
    const props = createMockProps({
      table: {
        options: {
          meta: {
            updateData: mockUpdateData,
            isCellSelected: () => false,
            handleCellMouseDown: vi.fn(),
            handleCellMouseEnter: vi.fn(),
            handleCellMouseUp: vi.fn(),
            clearSelection: vi.fn(),
            setFocusedCell: vi.fn(),
          },
        },
        getRowModel: () => ({
          rows: [{ index: 0 }, { index: 1 }, { index: 2 }],
        }),
      } as never,
    });

    render(<EditableCell {...props} />);

    const cell = screen.getByRole("button");
    await user.dblClick(cell);

    await waitFor(async () => {
      const textarea = screen.getByRole("textbox");
      await user.clear(textarea);
      await user.type(textarea, "new value");
      textarea.blur();
    });

    await waitFor(() => {
      expect(mockUpdateData).toHaveBeenCalledWith(0, "col0", "new value");
    });
  });

  it("should save value on Enter key in edit mode", async () => {
    const user = userEvent.setup();
    const mockUpdateData = vi.fn();
    const props = createMockProps({
      table: {
        options: {
          meta: {
            updateData: mockUpdateData,
            isCellSelected: () => false,
            handleCellMouseDown: vi.fn(),
            handleCellMouseEnter: vi.fn(),
            handleCellMouseUp: vi.fn(),
            clearSelection: vi.fn(),
            setFocusedCell: vi.fn(),
          },
        },
        getRowModel: () => ({
          rows: [{ index: 0 }, { index: 1 }, { index: 2 }],
        }),
      } as never,
    });

    render(<EditableCell {...props} />);

    const cell = screen.getByRole("button");
    await user.dblClick(cell);

    await waitFor(async () => {
      const textarea = screen.getByRole("textbox");
      await user.clear(textarea);
      await user.type(textarea, "updated");
      await user.keyboard("{Enter}");
    });

    await waitFor(() => {
      expect(mockUpdateData).toHaveBeenCalledWith(0, "col0", "updated");
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    });
  });

  it("should cancel edit on Escape key", async () => {
    const user = userEvent.setup();
    const mockUpdateData = vi.fn();
    const props = createMockProps({
      getValue: (() => "original") as never,
      table: {
        options: {
          meta: {
            updateData: mockUpdateData,
            isCellSelected: () => false,
            handleCellMouseDown: vi.fn(),
            handleCellMouseEnter: vi.fn(),
            handleCellMouseUp: vi.fn(),
            clearSelection: vi.fn(),
            setFocusedCell: vi.fn(),
          },
        },
        getRowModel: () => ({
          rows: [{ index: 0 }, { index: 1 }, { index: 2 }],
        }),
      } as never,
    });

    render(<EditableCell {...props} />);

    const cell = screen.getByRole("button");
    await user.dblClick(cell);

    await waitFor(async () => {
      const textarea = screen.getByRole("textbox");
      await user.clear(textarea);
      await user.type(textarea, "changed");
      await user.keyboard("{Escape}");
    });

    await waitFor(() => {
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      expect(screen.getByText("original")).toBeInTheDocument();
    });
  });

  it("フィルハンドルは、フィルハンドルを出すセルにだけ表示する", () => {
    const renderWithHandleAt = (row: number) =>
      render(
        <EditableCell
          {...createMockProps({
            table: {
              options: {
                meta: {
                  isCellSelected: (r: number, c: number) => r === 0 && c === 0,
                  fillHandleCell: { row, col: 0 },
                },
              },
              getRowModel: () => ({ rows: [{ index: 0 }] }),
            } as never,
          })}
        />
      );

    renderWithHandleAt(1);
    expect(screen.queryByLabelText("Auto fill handle")).not.toBeInTheDocument();
    cleanup();
    renderWithHandleAt(0);
    expect(screen.getByLabelText("Auto fill handle")).toBeInTheDocument();
  });

  it("フィルハンドルのダブルクリックは下へ埋める操作になり、セルの編集は始めない", () => {
    const handleFillDoubleClick = vi.fn();
    render(
      <EditableCell
        {...createMockProps({
          table: {
            options: {
              meta: {
                isCellSelected: (r: number, c: number) => r === 0 && c === 0,
                fillHandleCell: { row: 0, col: 0 },
                handleFillDoubleClick,
              },
            },
            getRowModel: () => ({ rows: [{ index: 0 }] }),
          } as never,
        })}
      />
    );
    const handle = screen.getByLabelText("Auto fill handle");

    fireEvent.click(handle);
    fireEvent.click(handle);
    fireEvent.doubleClick(handle);

    expect(handleFillDoubleClick).toHaveBeenCalledExactlyOnceWith(0, 0);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("should render with selected state", () => {
    const props = createMockProps({
      table: {
        options: {
          meta: {
            isCellSelected: (row: number, col: number) => row === 0 && col === 0,
            fillHandleCell: { row: 0, col: 0 },
            updateData: vi.fn(),
            handleCellMouseDown: vi.fn(),
            handleCellMouseEnter: vi.fn(),
            handleCellMouseUp: vi.fn(),
            clearSelection: vi.fn(),
            setFocusedCell: vi.fn(),
          },
        },
        getRowModel: () => ({
          rows: [{ index: 0 }, { index: 1 }, { index: 2 }],
        }),
      } as never,
    });

    render(<EditableCell {...props} />);

    const cell = screen.getByLabelText("Auto fill handle");
    expect(cell).toBeInTheDocument();
  });

  it("should handle numeric values", () => {
    const props = createMockProps({ getValue: (() => 123) as never });
    render(<EditableCell {...props} />);

    expect(screen.getByText("123")).toBeInTheDocument();
  });

  it("should handle boolean values", () => {
    const props = createMockProps({ getValue: (() => true) as never });
    render(<EditableCell {...props} />);

    expect(screen.getByText("true")).toBeInTheDocument();
  });
  describe("IME入力", () => {
    it("IME変換中のEnterでは編集を確定しない", async () => {
      const props = createMockProps();
      const updateData = props.table.options.meta?.updateData as ReturnType<typeof vi.fn>;
      render(<EditableCell {...props} />);
      const cell = screen.getByRole("button");
      cell.focus();
      fireEvent.keyDown(cell, { key: "F2" });
      const textarea = await screen.findByRole("textbox");

      fireEvent.keyDown(textarea, { key: "Enter", isComposing: true });
      fireEvent.keyDown(textarea, { key: "Enter", keyCode: 229 });

      expect(screen.getByRole("textbox")).toBeInTheDocument();
      expect(updateData).not.toHaveBeenCalled();
    });

    it("IME変換中のEscapeでは編集をキャンセルしない", async () => {
      const props = createMockProps();
      render(<EditableCell {...props} />);
      const cell = screen.getByRole("button");
      cell.focus();
      fireEvent.keyDown(cell, { key: "F2" });
      const textarea = await screen.findByRole("textbox");

      fireEvent.keyDown(textarea, { key: "Escape", isComposing: true });

      expect(screen.getByRole("textbox")).toBeInTheDocument();
    });

    it("変換確定後のEnterでは編集を確定する", async () => {
      const props = createMockProps();
      const updateData = props.table.options.meta?.updateData as ReturnType<typeof vi.fn>;
      render(<EditableCell {...props} />);
      const cell = screen.getByRole("button");
      cell.focus();
      fireEvent.keyDown(cell, { key: "F2" });
      const textarea = await screen.findByRole("textbox");

      fireEvent.keyDown(textarea, { key: "Enter", isComposing: false });

      expect(updateData).toHaveBeenCalledWith(0, "col0", "test value");
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    });

    it("選択中にIMEで入力開始(Processキー)すると、preventDefaultせず空の編集状態になる", async () => {
      const props = createMockProps();
      render(<EditableCell {...props} />);
      const cell = screen.getByRole("button");
      cell.focus();

      const notPrevented = fireEvent.keyDown(cell, { key: "Process", keyCode: 229 });

      expect(notPrevented).toBe(true);
      const textarea = await screen.findByRole("textbox");
      expect(textarea).toHaveValue("");
      await waitFor(() => expect(textarea).toHaveFocus());
    });

    it("keyCode 229のみ(keyがProcess以外)でも編集を開始する", async () => {
      const props = createMockProps();
      render(<EditableCell {...props} />);
      const cell = screen.getByRole("button");
      cell.focus();

      fireEvent.keyDown(cell, { key: "a", keyCode: 229 });

      expect(await screen.findByRole("textbox")).toHaveValue("");
    });
  });
});

describe("EditableCell 行の高さ", () => {
  it("表示位置がデータ位置と違っても、行の高さはデータ位置で取得する", () => {
    // ソート中: データ位置2の行が先頭(表示位置0)に表示されている
    const getRowHeight = vi.fn((dataRowIndex: number) => (dataRowIndex === 2 ? 100 : 40));
    const props = createMockProps({
      row: { index: 2 } as never,
      table: {
        options: {
          meta: { getViewRowIndex: () => 0, getRowHeight },
        },
        getRowModel: () => ({ rows: [{ index: 2 }, { index: 0 }, { index: 1 }] }),
      } as never,
    });

    render(<EditableCell {...props} />);

    expect(screen.getByRole("button")).toHaveStyle({ height: "100px" });
  });
});

describe("EditableCell 編集開始キー", () => {
  // 仕様変更: 空白も文字の入力として扱い、値を空白 1 文字で置き換えて入力を始める
  it("Spaceは空白 1 文字で入力を始め、余分な空白は足されない", async () => {
    const user = userEvent.setup();
    render(<EditableCell {...createMockProps()} />);

    screen.getByRole("button").focus();
    await user.keyboard(" ");

    expect(screen.getByRole("textbox")).toHaveValue(" ");
  });
});
