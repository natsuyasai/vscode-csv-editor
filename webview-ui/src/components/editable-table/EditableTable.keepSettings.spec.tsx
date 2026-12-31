import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import type { CellAlignment } from "@/types";
import { EditableTable } from "./EditableTable";

/**
 * 列・行の挿入/削除でも、列幅・文字寄せ・行の高さが同じ列・行に付いたままになる (issue #86)
 */

vi.mock("@vscode-elements/react-elements", () => ({
  VscodeDivider: () => null,
}));
vi.mock("../header/Header", () => ({
  Header: (props: {
    onAlignmentChange?: (alignment: CellAlignment) => void;
    onInsertColumn?: () => void;
    onInsertRow?: () => void;
  }) => (
    <div>
      <button
        onClick={() => props.onAlignmentChange?.({ vertical: "center", horizontal: "right" })}
      >
        align-right
      </button>
      <button onClick={() => props.onInsertColumn?.()}>insert-column</button>
      <button onClick={() => props.onInsertRow?.()}>insert-row</button>
    </div>
  ),
}));
vi.mock("../common/PortalManager", () => ({
  PortalManager: () => null,
}));

const initialCsv = [
  ["name", "num"],
  ["a", "3"],
  ["b", "1"],
  ["c", "2"],
];

const Wrapper = () => {
  const [csv, setCsv] = useState(initialCsv);
  return <EditableTable csvArray={csv} theme="light" setCSVArray={setCsv} onApply={vi.fn()} />;
};

beforeEach(() => {
  // jsdomでは要素サイズが0になり仮想スクロールが行を描画しないため、サイズを与える
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, value: 600 });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, value: 800 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, value: 600 });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 800 });
  Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: vi.fn() });
});

const dataRows = () => Array.from(document.querySelectorAll<HTMLElement>("tbody tr"));
const rowByName = (name: string) => {
  const row = dataRows().find((tr) =>
    Array.from(tr.querySelectorAll('td[data-col-index] > div[role="button"]')).some(
      (cell) => cell.textContent === name
    )
  );
  if (!row) throw new Error(`row ${name} not found`);
  return row;
};
const tdOf = (rowName: string, colIdx: number) =>
  rowByName(rowName).querySelector<HTMLElement>(`td[data-col-index="${colIdx}"]`)!;
const rowIndexCellOf = (rowName: string) =>
  rowByName(rowName).querySelector<HTMLElement>('td:first-child div[role="button"]')!;
const headerOf = (text: string) => screen.getByText(text).closest<HTMLElement>("[tabindex]")!;
const selectHeader = (text: string) => {
  const header = headerOf(text);
  fireEvent.focus(header);
  fireEvent.click(header);
};
const drag = (handle: Element, axis: "x" | "y", delta: number) => {
  fireEvent.mouseDown(handle, { clientX: 0, clientY: 0 });
  fireEvent.mouseMove(document, axis === "x" ? { clientX: delta } : { clientY: delta });
  fireEvent.mouseUp(document);
};
const widthOf = (td: HTMLElement) => td.style.width;
const press = (key: string) =>
  fireEvent.keyDown(document.body, { key, shiftKey: true, ctrlKey: true });
const undo = () => fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
const redo = () => fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
const widen = (text: string, delta: number) => {
  const handle = headerOf(text).closest("th")!.querySelector('[class*="headerResizeHandle"]')!;
  act(() => drag(handle, "x", delta));
};
const heighten = (name: string, delta: number) => {
  const handle = rowByName(name).querySelector('[class*="_resizeHandle"]')!;
  act(() => drag(handle, "y", delta));
};
const filterInput = (name: string) =>
  screen.getByLabelText<HTMLInputElement>(`列「${name}」のフィルター`);

const columnValues = (colIdx: number) =>
  dataRows().map(
    (tr) =>
      tr.querySelector<HTMLElement>(`td[data-col-index="${colIdx}"] > div[role="button"]`)
        ?.textContent
  );
// 列見出しはフォーカス→クリック(選択)→Enter でソートされる
const sortBy = (text: string) => {
  selectHeader(text);
  fireEvent.keyDown(headerOf(text), { key: "Enter" });
};

describe("EditableTable 列見出しの Backspace", () => {
  it("Backspace で編集を始めて Escape で取り消すと、列名は元のまま残る", () => {
    render(<Wrapper />);
    selectHeader("name");
    fireEvent.keyDown(headerOf("name"), { key: "Backspace" });

    const textarea = document.querySelector<HTMLTextAreaElement>("thead textarea")!;
    expect(textarea.value).toBe("");
    fireEvent.keyDown(textarea, { key: "Escape" });

    expect(screen.getByText("name")).toBeTruthy();
  });
});

describe("EditableTable ソートの追従", () => {
  it("左に列を挿入しても、ソートは同じ列に付いたままになる", () => {
    render(<Wrapper />);
    sortBy("num");
    expect(columnValues(0)).toEqual(["b", "c", "a"]);

    selectHeader("name");
    fireEvent.click(screen.getByText("insert-column")); // name の左に挿入

    expect(columnValues(1)).toEqual(["b", "c", "a"]); // num の昇順のまま
    expect(columnValues(2)).toEqual(["1", "2", "3"]);
  });

  it("左の列を削除しても、ソートは同じ列に付いたままになる", () => {
    render(<Wrapper />);
    sortBy("num");

    selectHeader("name");
    press("D"); // 列削除

    expect(columnValues(0)).toEqual(["1", "2", "3"]);
  });

  it("ソートしている列を削除すると、ソートは解除される", () => {
    render(<Wrapper />);
    sortBy("num");
    expect(columnValues(0)).toEqual(["b", "c", "a"]);

    selectHeader("num");
    press("D"); // 列削除

    expect(columnValues(0)).toEqual(["a", "b", "c"]);
  });
});

describe("EditableTable 設定の追従 (#86)", () => {
  it("列幅: 左に列を挿入しても、広げた列の幅がその列に付いたままになる", () => {
    render(<Wrapper />);
    const handle = headerOf("num").closest("th")!.querySelector('[class*="headerResizeHandle"]')!;
    act(() => drag(handle, "x", 100));
    expect(widthOf(tdOf("a", 1))).toBe("250px");

    selectHeader("name");
    fireEvent.click(screen.getByText("insert-column")); // name の左に挿入

    expect(widthOf(tdOf("a", 2))).toBe("250px"); // num は右へずれて幅を維持
    expect(widthOf(tdOf("a", 0))).toBe("150px"); // 新しい列は既定幅
    expect(widthOf(tdOf("a", 1))).toBe("150px"); // name も既定幅
  });

  it("文字寄せ: 左に列を挿入しても、右寄せの列がその列に付いたままになる", () => {
    render(<Wrapper />);
    selectHeader("num");
    fireEvent.click(screen.getByText("align-right"));
    expect(tdOf("a", 1).style.textAlign).toBe("right");

    selectHeader("name");
    fireEvent.click(screen.getByText("insert-column"));

    expect(tdOf("a", 2).style.textAlign).toBe("right");
    expect(tdOf("a", 1).style.textAlign).toBe("left");
    expect(tdOf("a", 0).style.textAlign).toBe("left");
  });

  it("列削除: 左の列を削除しても、広げた列の幅と右寄せがその列に付いたままになる", () => {
    render(<Wrapper />);
    const handle = headerOf("num").closest("th")!.querySelector('[class*="headerResizeHandle"]')!;
    act(() => drag(handle, "x", 100));
    selectHeader("num");
    fireEvent.click(screen.getByText("align-right"));

    selectHeader("name");
    press("D"); // 列削除

    // name 列が消え、先頭の num 列(値 "3" の列)に幅と右寄せが残る
    expect(widthOf(tdOf("3", 0))).toBe("250px");
    expect(tdOf("3", 0).style.textAlign).toBe("right");
  });

  it("行の高さ: 上に行を挿入しても、高さを変えた行がその行に付いたままになる", () => {
    render(<Wrapper />);
    const handle = rowByName("b").querySelector('[class*="_resizeHandle"]')!;
    act(() => drag(handle, "y", 60));
    expect(rowByName("b").style.height).toBe("100px");

    fireEvent.click(rowIndexCellOf("a"));
    fireEvent.click(screen.getByText("insert-row")); // a の上に挿入

    expect(rowByName("b").style.height).toBe("100px");
    expect(rowByName("a").style.height).toBe("40px");
    expect(rowByName("c").style.height).toBe("40px");
  });

  it("行削除: 上の行を削除しても、高さを変えた行がその行に付いたままになる", () => {
    render(<Wrapper />);
    const handle = rowByName("b").querySelector('[class*="_resizeHandle"]')!;
    act(() => drag(handle, "y", 60));

    fireEvent.click(rowIndexCellOf("a"));
    press("D"); // 行削除

    expect(rowByName("b").style.height).toBe("100px");
    expect(rowByName("c").style.height).toBe("40px");
  });
});

describe("EditableTable 元に戻す・やり直しと設定の追従 (formal/quint/columnHistory.qnt)", () => {
  it("左の列の削除を元に戻しても、ソートは同じ列に付いたままになる", () => {
    render(<Wrapper />);
    sortBy("num");
    selectHeader("name");
    press("D"); // 列削除

    undo();

    expect(columnValues(1)).toEqual(["1", "2", "3"]); // num の昇順のまま
    redo();
    expect(columnValues(0)).toEqual(["1", "2", "3"]);
  });

  it("左の列の削除を元に戻しても、フィルターは同じ列に付いたままになる", async () => {
    render(<Wrapper />);
    press("H"); // フィルター行を出す
    fireEvent.change(filterInput("num"), { target: { value: "3" } });
    await waitFor(() => expect(columnValues(0)).toEqual(["a"]));
    selectHeader("name");
    press("D");
    expect(columnValues(0)).toEqual(["3"]);

    undo();

    expect(filterInput("num").value).toBe("3");
    expect(filterInput("name").value).toBe("");
    expect(columnValues(0)).toEqual(["a"]);
  });

  it("ソートしている列の削除を元に戻すと、ソートも戻る", () => {
    render(<Wrapper />);
    sortBy("num");
    selectHeader("num");
    press("D");
    expect(columnValues(0)).toEqual(["a", "b", "c"]);

    undo();

    expect(columnValues(0)).toEqual(["b", "c", "a"]);
  });

  it("列の削除を元に戻すと、列幅と文字寄せも戻る", () => {
    render(<Wrapper />);
    widen("num", 100);
    selectHeader("num");
    fireEvent.click(screen.getByText("align-right"));
    selectHeader("name");
    press("D");

    undo();

    expect(widthOf(tdOf("a", 0))).toBe("150px");
    expect(widthOf(tdOf("a", 1))).toBe("250px");
    expect(tdOf("a", 1).style.textAlign).toBe("right");

    selectHeader("num");
    press("D");
    undo();
    expect(widthOf(tdOf("a", 1))).toBe("250px");
    expect(tdOf("a", 1).style.textAlign).toBe("right");
  });

  it("列の挿入を元に戻してやり直しても、列幅は同じ列に付いたままになる", () => {
    render(<Wrapper />);
    widen("num", 100);
    selectHeader("name");
    fireEvent.click(screen.getByText("insert-column"));

    undo();
    expect(widthOf(tdOf("a", 1))).toBe("250px");
    redo();
    expect(widthOf(tdOf("a", 2))).toBe("250px");
    expect(widthOf(tdOf("a", 1))).toBe("150px");
  });

  it("挿入した列の幅を変えて、挿入を元に戻してやり直すと、幅も戻る", () => {
    render(<Wrapper />);
    selectHeader("name");
    fireEvent.click(screen.getByText("insert-column"));
    widen("new column", 100);

    undo();
    expect(widthOf(tdOf("a", 0))).toBe("150px");
    redo();
    expect(widthOf(tdOf("a", 0))).toBe("250px");
    expect(widthOf(tdOf("a", 1))).toBe("150px");
  });

  it("行の削除・挿入を元に戻しても、高さを変えた行がその行に付いたままになる", () => {
    render(<Wrapper />);
    heighten("b", 60);
    fireEvent.click(rowIndexCellOf("a"));
    press("D"); // 行削除
    undo();
    expect(rowByName("b").style.height).toBe("100px");
    expect(rowByName("a").style.height).toBe("40px");

    fireEvent.click(rowIndexCellOf("a"));
    press("I"); // 上に行を挿入
    undo();
    expect(rowByName("b").style.height).toBe("100px");
    expect(rowByName("c").style.height).toBe("40px");
  });

  it("高さを変えた行の削除を元に戻すと、高さも戻る", () => {
    render(<Wrapper />);
    heighten("b", 60);
    fireEvent.click(rowIndexCellOf("b"));
    press("D");
    expect(rowByName("c").style.height).toBe("40px");

    undo();

    expect(rowByName("b").style.height).toBe("100px");
    expect(rowByName("c").style.height).toBe("40px");
  });

  it("セルの編集を元に戻しても、編集の後に変えた列幅は変わらない", () => {
    render(<Wrapper />);
    selectHeader("name");
    fireEvent.click(screen.getByText("insert-column"));
    fireEvent.keyDown(tdOf("a", 1).querySelector('[role="button"]')!, { key: "F2" });
    const textarea = document.querySelector<HTMLTextAreaElement>("tbody textarea")!;
    fireEvent.change(textarea, { target: { value: "z" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    widen("num", 100);

    undo();

    expect(widthOf(tdOf("a", 2))).toBe("250px");
    undo();
    expect(widthOf(tdOf("a", 1))).toBe("250px");
  });
});
