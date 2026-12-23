import { renderHook, act } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { useColumnAlignment } from "@/hooks/useColumnAlignment";
import type { CellAlignment } from "@/types";

describe("useColumnAlignment", () => {
  it("初期状態では列の配置が空", () => {
    const { result } = renderHook(() => useColumnAlignment(null));

    expect(result.current.columnAlignments).toEqual({});
  });

  it("getCurrentAlignmentでデフォルト配置を返す（列未選択）", () => {
    const { result } = renderHook(() => useColumnAlignment(null));

    const alignment = result.current.getCurrentAlignment();
    expect(alignment).toEqual({ vertical: "center", horizontal: "left" });
  });

  it("getCurrentAlignmentでデフォルト配置を返す（配置未設定）", () => {
    const { result } = renderHook(() => useColumnAlignment(0));

    const alignment = result.current.getCurrentAlignment();
    expect(alignment).toEqual({ vertical: "center", horizontal: "left" });
  });

  it("handleAlignmentChangeで列の配置を変更", () => {
    const { result } = renderHook(({ columnIndex }) => useColumnAlignment(columnIndex), {
      initialProps: { columnIndex: 0 },
    });

    const newAlignment: CellAlignment = { vertical: "top", horizontal: "center" };

    act(() => {
      result.current.handleAlignmentChange(newAlignment);
    });

    expect(result.current.columnAlignments[0]).toEqual(newAlignment);
    expect(result.current.getCurrentAlignment()).toEqual(newAlignment);
  });

  it("handleAlignmentChangeで列未選択時は何もしない", () => {
    const { result } = renderHook(() => useColumnAlignment(null));

    const newAlignment: CellAlignment = { vertical: "top", horizontal: "center" };

    act(() => {
      result.current.handleAlignmentChange(newAlignment);
    });

    expect(result.current.columnAlignments).toEqual({});
  });

  it("複数の列に異なる配置を設定", () => {
    const { result, rerender } = renderHook(({ columnIndex }) => useColumnAlignment(columnIndex), {
      initialProps: { columnIndex: 0 },
    });

    // 列0に配置を設定
    const alignment0: CellAlignment = { vertical: "top", horizontal: "left" };
    act(() => {
      result.current.handleAlignmentChange(alignment0);
    });

    // 列1に配置を設定
    rerender({ columnIndex: 1 });
    const alignment1: CellAlignment = { vertical: "bottom", horizontal: "right" };
    act(() => {
      result.current.handleAlignmentChange(alignment1);
    });

    // 両方の配置が保持されていることを確認
    expect(result.current.columnAlignments[0]).toEqual(alignment0);
    expect(result.current.columnAlignments[1]).toEqual(alignment1);
  });

  it("getColumnAlignmentで指定列の配置を取得", () => {
    const { result } = renderHook(({ columnIndex }) => useColumnAlignment(columnIndex), {
      initialProps: { columnIndex: 0 },
    });

    const alignment: CellAlignment = { vertical: "top", horizontal: "center" };

    act(() => {
      result.current.handleAlignmentChange(alignment);
    });

    expect(result.current.getColumnAlignment(0)).toEqual(alignment);
    expect(result.current.getColumnAlignment(1)).toBeUndefined();
  });

  it("選択列を変更してもgetCurrentAlignmentは正しい配置を返す", () => {
    const { result, rerender } = renderHook(({ columnIndex }) => useColumnAlignment(columnIndex), {
      initialProps: { columnIndex: 0 },
    });

    const alignment0: CellAlignment = { vertical: "top", horizontal: "left" };
    act(() => {
      result.current.handleAlignmentChange(alignment0);
    });

    // 列1に切り替え
    rerender({ columnIndex: 1 });
    const alignment1: CellAlignment = { vertical: "bottom", horizontal: "right" };
    act(() => {
      result.current.handleAlignmentChange(alignment1);
    });

    // 列0に戻る
    rerender({ columnIndex: 0 });
    expect(result.current.getCurrentAlignment()).toEqual(alignment0);

    // 列1に戻る
    rerender({ columnIndex: 1 });
    expect(result.current.getCurrentAlignment()).toEqual(alignment1);
  });

  it("配置の更新が既存の配置を上書き", () => {
    const { result } = renderHook(({ columnIndex }) => useColumnAlignment(columnIndex), {
      initialProps: { columnIndex: 0 },
    });

    const alignment1: CellAlignment = { vertical: "top", horizontal: "left" };
    act(() => {
      result.current.handleAlignmentChange(alignment1);
    });

    const alignment2: CellAlignment = { vertical: "bottom", horizontal: "right" };
    act(() => {
      result.current.handleAlignmentChange(alignment2);
    });

    expect(result.current.getCurrentAlignment()).toEqual(alignment2);
    expect(result.current.columnAlignments[0]).toEqual(alignment2);
  });
});

describe("useColumnAlignment 列の挿入・削除・移動への追従 (#86)", () => {
  const right = { vertical: "center", horizontal: "right" } as const;
  const setup = () => {
    const hook = renderHook(({ columnIndex }) => useColumnAlignment(columnIndex), {
      initialProps: { columnIndex: 1 },
    });
    act(() => hook.result.current.handleAlignmentChange(right));
    return hook.result;
  };

  it("列挿入で文字寄せが同じ列に付いたままになる", () => {
    const result = setup();
    act(() => result.current.onColumnInserted(0));
    expect(result.current.getColumnAlignment(1)).toBeUndefined();
    expect(result.current.getColumnAlignment(2)).toEqual(right);
  });

  it("列削除で文字寄せが同じ列に付いたままになり、削除列の設定は消える", () => {
    const result = setup();
    act(() => result.current.onColumnDeleted(0));
    expect(result.current.getColumnAlignment(0)).toEqual(right);
    expect(result.current.getColumnAlignment(1)).toBeUndefined();
    act(() => result.current.onColumnDeleted(0));
    expect(result.current.columnAlignments).toEqual({});
  });

  it("列移動で文字寄せが列に付いていく", () => {
    const result = setup();
    act(() => result.current.onColumnMoved(1, 0));
    expect(result.current.getColumnAlignment(0)).toEqual(right);
    expect(result.current.getColumnAlignment(1)).toBeUndefined();
  });
});

describe("useColumnAlignment 複数列の選択", () => {
  it("選択している列のすべてに配置を適用する", () => {
    const { result } = renderHook(() => useColumnAlignment(1, 3));
    const alignment: CellAlignment = { vertical: "top", horizontal: "right" };

    act(() => result.current.handleAlignmentChange(alignment));

    expect(result.current.columnAlignments).toEqual({ 1: alignment, 2: alignment, 3: alignment });
    expect(result.current.getCurrentAlignment()).toEqual(alignment);
  });
});
