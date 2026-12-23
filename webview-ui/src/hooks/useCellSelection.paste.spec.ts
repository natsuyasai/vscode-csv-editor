import { act, renderHook } from "@testing-library/react";
import { useCellSelection } from "./useCellSelection";

type Update = { rowIdx: number; colIdx: number; value: string };

const data = Array.from({ length: 4 }, (_, i) => ({ col0: `a${i}`, col1: `b${i}` }));

const setup = (clipboardText: string) => {
  const writes: string[] = [];
  const calls: Array<{ cells: Update[]; expand: boolean | undefined }> = [];
  Object.assign(navigator, {
    clipboard: {
      readText: () => Promise.resolve(clipboardText),
      writeText: (text: string) => {
        writes.push(text);
        return Promise.resolve();
      },
    },
  });
  const { result } = renderHook(() =>
    useCellSelection(
      data,
      () => {},
      (cells, options) => calls.push({ cells, expand: options?.expand })
    )
  );
  const select = (from: [number, number], to: [number, number] = from) => {
    act(() => result.current.handleCellMouseDown(...from));
    act(() => result.current.handleCellMouseEnter(...to));
    act(() => result.current.handleCellMouseUp());
  };
  const paste = () => act(() => result.current.handlePaste());
  const written = () => calls[0].cells.map((c) => `${c.rowIdx},${c.colIdx}=${c.value}`);
  const selected = () => {
    const range = result.current.selectionRange;
    const keys: string[] = [];
    for (let row = range?.startRow ?? 0; row <= (range?.endRow ?? -1); row++) {
      for (let col = range?.startCol ?? 0; col <= (range?.endCol ?? -1); col++) {
        keys.push(`${row}-${col}`);
      }
    }
    return keys;
  };
  return { result, calls, writes, select, paste, written, selected };
};

describe("useCellSelection 貼り付け", () => {
  it("値1つは選択範囲の全セルに入る", async () => {
    const { select, paste, written, selected } = setup("x");
    select([0, 0], [1, 1]);

    await paste();

    expect(written()).toEqual(["0,0=x", "0,1=x", "1,0=x", "1,1=x"]);
    expect(selected()).toEqual(["0-0", "0-1", "1-0", "1-1"]);
  });

  it("選択範囲が行数・列数の整数倍ならタイル状に繰り返す", async () => {
    const { select, paste, written } = setup("p\tq\nr\ts");
    select([0, 0], [3, 1]);

    await paste();

    expect(written()).toEqual([
      "0,0=p",
      "0,1=q",
      "1,0=r",
      "1,1=s",
      "2,0=p",
      "2,1=q",
      "3,0=r",
      "3,1=s",
    ]);
  });

  it("整数倍でなければ左上から貼り付け、貼り付けた範囲を選択する", async () => {
    const { select, paste, written, selected } = setup("p\nq");
    select([0, 0], [2, 0]);

    await paste();

    expect(written()).toEqual(["0,0=p", "1,0=q"]);
    expect(selected()).toEqual(["0-0", "1-0"]);
  });

  it("表を広げる指定を付けて書き込み、下端を超える行はデータの末尾に続ける", async () => {
    const { calls, select, paste, written } = setup("x\ny\nz");
    select([3, 0]);

    await paste();

    expect(calls[0].expand).toBe(true);
    expect(written()).toEqual(["3,0=x", "4,0=y", "5,0=z"]);
  });

  it("右下の範囲外まで貼り付けた範囲が選択される", async () => {
    const { select, paste, selected } = setup("x\ty\nz\tw");
    select([3, 1]);

    await paste();

    expect(selected()).toEqual(["3-1", "3-2", "4-1", "4-2"]);
  });

  it("クリップボードが空なら何もせず、選択も残る", async () => {
    const { calls, select, paste, selected } = setup("");
    select([0, 0], [1, 0]);

    await paste();

    expect(calls).toHaveLength(0);
    expect(selected()).toEqual(["0-0", "1-0"]);
  });
});

describe("useCellSelection コピー", () => {
  it.each([
    ["末尾が空のセル", ["a", ""], "a\n\n"],
    ["空のセル1つ", [""], "\n"],
  ])("%sは、貼り付けで行数が減らない形にする", async (_name, values, expected) => {
    const writes: string[] = [];
    Object.assign(navigator, {
      clipboard: {
        writeText: (text: string) => {
          writes.push(text);
          return Promise.resolve();
        },
      },
    });
    const rows = values.map((value) => ({ col0: value }));
    const { result } = renderHook(() => useCellSelection(rows, () => {}));
    act(() => result.current.handleCellMouseDown(0, 0));
    act(() => result.current.handleCellMouseEnter(values.length - 1, 0));

    await act(() => result.current.handleCopy());

    expect(writes).toEqual([expected]);
  });
});

describe("useCellSelection 削除と切り取り", () => {
  it("選択中の全セルを1回の書き込みで空にし、選択は残す", () => {
    const { result, calls, select, written } = setup("");
    select([0, 0], [1, 1]);

    act(() => result.current.clearSelectedValues());

    expect(calls).toHaveLength(1);
    expect(written()).toEqual(["0,0=", "0,1=", "1,0=", "1,1="]);
    expect(result.current.selectedCount).toBe(4);
  });

  it("切り取りはコピーしてから空にする", async () => {
    const { result, writes, select, written } = setup("");
    select([0, 0], [1, 0]);

    await act(() => result.current.handleCut());

    expect(writes).toEqual(["a0\na1"]);
    expect(written()).toEqual(["0,0=", "1,0="]);
  });

  it("コピーに失敗したら空にしない", async () => {
    const { result, calls, select } = setup("");
    Object.assign(navigator, {
      clipboard: { writeText: () => Promise.reject(new Error("denied")) },
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    select([0, 0]);

    await act(() => result.current.handleCut());

    expect(calls).toHaveLength(0);
    error.mockRestore();
  });

  it("選択がなければ切り取りは何もしない", async () => {
    const { result, calls, writes } = setup("");

    await act(() => result.current.handleCut());

    expect(writes).toHaveLength(0);
    expect(calls).toHaveLength(0);
  });
});
