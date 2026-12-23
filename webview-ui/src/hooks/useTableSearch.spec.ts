import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";
import { useTableSearch, type UseTableSearchOptions } from "@/hooks/useTableSearch";
import { ROW_IDX_KEY, ROW_ID_KEY } from "@/types";

describe("useTableSearch", () => {
  let mockData: Array<Record<string, unknown>>;
  let mockScrollToRow: Mock<(viewRowIdx: number, colIdx: number) => void>;

  beforeEach(() => {
    mockData = [
      { [ROW_IDX_KEY]: "1", [ROW_ID_KEY]: "id1", col0: "Apple", col1: "Red", col2: "Fruit" },
      { [ROW_IDX_KEY]: "2", [ROW_ID_KEY]: "id2", col0: "Banana", col1: "Yellow", col2: "Fruit" },
      {
        [ROW_IDX_KEY]: "3",
        [ROW_ID_KEY]: "id3",
        col0: "Carrot",
        col1: "Orange",
        col2: "Vegetable",
      },
    ];

    mockScrollToRow = vi.fn<(viewRowIdx: number, colIdx: number) => void>();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("初期状態では検索が閉じられている", () => {
    const { result } = renderHook(() => useTableSearch(mockData, mockScrollToRow));

    expect(result.current.searchOpen).toBe(false);
    expect(result.current.matchedItemPositions).toEqual([]);
    expect(result.current.searchedSelectedItemIdx).toBe(0);
  });

  it("openSearchで検索を開く", () => {
    const { result } = renderHook(() => useTableSearch(mockData, mockScrollToRow));

    act(() => {
      result.current.openSearch();
    });

    expect(result.current.searchOpen).toBe(true);
  });

  it("handleSearchで検索結果を取得", () => {
    const { result } = renderHook(() => useTableSearch(mockData, mockScrollToRow));

    act(() => {
      result.current.handleSearch("fruit");
    });

    // "Fruit" が2回マッチ（行0と行1）
    expect(result.current.matchedItemPositions.length).toBe(2);
    expect(result.current.matchedItemPositions[0]).toEqual({ rowIdx: 0, colIdx: 2 });
    expect(result.current.matchedItemPositions[1]).toEqual({ rowIdx: 1, colIdx: 2 });
    expect(result.current.searchedSelectedItemIdx).toBe(0);

    // 最初のマッチ位置にスクロール
    expect(mockScrollToRow).toHaveBeenCalledWith(0, 2);
  });

  it("handleSearchで大文字小文字を区別しない", () => {
    const { result } = renderHook(() => useTableSearch(mockData, mockScrollToRow));

    act(() => {
      result.current.handleSearch("APPLE");
    });

    expect(result.current.matchedItemPositions.length).toBe(1);
    expect(result.current.matchedItemPositions[0]).toEqual({ rowIdx: 0, colIdx: 0 });
  });

  it("handleSearchで空文字列を検索しても何もしない", () => {
    const { result } = renderHook(() => useTableSearch(mockData, mockScrollToRow));

    act(() => {
      result.current.handleSearch("");
    });

    expect(result.current.matchedItemPositions).toEqual([]);
  });

  it("handleSearchでマッチがない場合は何もしない", () => {
    const { result } = renderHook(() => useTableSearch(mockData, mockScrollToRow));

    act(() => {
      result.current.handleSearch("NotFound");
    });

    expect(result.current.matchedItemPositions).toEqual([]);
  });

  it("handleNextSearchで次の検索結果に移動", () => {
    const { result } = renderHook(() => useTableSearch(mockData, mockScrollToRow));

    // 検索実行
    act(() => {
      result.current.handleSearch("fruit");
    });

    // 次の検索結果に移動
    act(() => {
      result.current.handleNextSearch();
    });

    expect(result.current.searchedSelectedItemIdx).toBe(1);
    expect(mockScrollToRow).toHaveBeenLastCalledWith(1, 2);
  });

  it("handleNextSearchで最後の検索結果から最初に戻る", () => {
    const { result } = renderHook(() => useTableSearch(mockData, mockScrollToRow));

    // 検索実行
    act(() => {
      result.current.handleSearch("fruit");
    });

    // 2回目の検索結果に移動
    act(() => {
      result.current.handleNextSearch();
    });

    // さらに次へ（最初に戻る）
    act(() => {
      result.current.handleNextSearch();
    });

    expect(result.current.searchedSelectedItemIdx).toBe(0);
    expect(mockScrollToRow).toHaveBeenLastCalledWith(0, 2);
  });

  it("handlePreviousSearchで前の検索結果に移動", () => {
    const { result } = renderHook(() => useTableSearch(mockData, mockScrollToRow));

    // 検索実行
    act(() => {
      result.current.handleSearch("fruit");
    });

    // 次の検索結果に移動
    act(() => {
      result.current.handleNextSearch();
    });

    // 前の検索結果に戻る
    act(() => {
      result.current.handlePreviousSearch();
    });

    expect(result.current.searchedSelectedItemIdx).toBe(0);
    expect(mockScrollToRow).toHaveBeenLastCalledWith(0, 2);
  });

  it("handlePreviousSearchで最初の検索結果から最後に戻る", () => {
    const { result } = renderHook(() => useTableSearch(mockData, mockScrollToRow));

    // 検索実行
    act(() => {
      result.current.handleSearch("fruit");
    });

    // 前へ（最後に戻る）
    act(() => {
      result.current.handlePreviousSearch();
    });

    expect(result.current.searchedSelectedItemIdx).toBe(1);
    expect(mockScrollToRow).toHaveBeenLastCalledWith(1, 2);
  });

  it("handleCloseSearchで検索状態をリセット", () => {
    const { result } = renderHook(() => useTableSearch(mockData, mockScrollToRow));

    // 検索を開いて実行
    act(() => {
      result.current.openSearch();
    });
    act(() => {
      result.current.handleSearch("fruit");
    });

    // 検索を閉じる
    act(() => {
      result.current.handleCloseSearch();
    });

    expect(result.current.searchOpen).toBe(false);
    expect(result.current.matchedItemPositions).toEqual([]);
    expect(result.current.searchedSelectedItemIdx).toBe(0);
  });

  it("ROW_IDX_KEYとROW_ID_KEYは検索対象外", () => {
    const { result } = renderHook(() => useTableSearch(mockData, mockScrollToRow));

    // ROW_IDX_KEYの値を検索
    act(() => {
      result.current.handleSearch("1");
    });

    // "Yellow" にマッチするが、ROW_IDX_KEYにはマッチしない
    expect(result.current.matchedItemPositions.length).toBe(0);

    // ROW_ID_KEYの値を検索
    act(() => {
      result.current.handleSearch("id1");
    });

    expect(result.current.matchedItemPositions.length).toBe(0);
  });

  const rowsWithIds = () => [
    { [ROW_ID_KEY]: "a", col0: "hit", col1: "x" },
    { [ROW_ID_KEY]: "b", col0: "x", col1: "Hit" },
    { [ROW_ID_KEY]: "c", col0: "hit", col1: "x" },
  ];

  const renderSearch = (
    initial: Array<Record<string, unknown>>,
    options: Partial<UseTableSearchOptions> = {}
  ) =>
    renderHook(({ rows, extra }) => useTableSearch(rows, mockScrollToRow, extra), {
      initialProps: { rows: initial, extra: options },
    });

  const current = (result: { current: ReturnType<typeof useTableSearch> }) =>
    result.current.matchedItemPositions[result.current.searchedSelectedItemIdx];

  describe("開始位置", () => {
    it("開始位置(フォーカス中のセル)以降の最初の一致が現在の一致になる", () => {
      const { result } = renderSearch(rowsWithIds(), { startPosition: { row: 1, col: 0 } });
      act(() => result.current.handleSearch("hit"));
      expect(current(result)).toEqual({ rowIdx: 1, colIdx: 1 });
    });

    it("開始位置より後に一致が無ければ先頭に戻る", () => {
      const { result } = renderSearch(rowsWithIds(), { startPosition: { row: 2, col: 1 } });
      act(() => result.current.handleSearch("hit"));
      expect(current(result)).toEqual({ rowIdx: 0, colIdx: 0 });
    });

    it("検索中にフォーカスが移ると、次へ・前へはその位置から数え、閉じても一致へは移らない", () => {
      const onClose = vi.fn();
      const rows = rowsWithIds();
      const { result, rerender } = renderSearch(rows, { onClose });
      act(() => result.current.handleSearch("hit"));
      rerender({ rows, extra: { onClose, startPosition: { row: 1, col: 1 } } });
      act(() => result.current.handleNextSearch());
      expect(current(result)).toEqual({ rowIdx: 2, colIdx: 0 });
      rerender({ rows, extra: { onClose, startPosition: { row: 1, col: 0 } } });
      act(() => result.current.handleCloseSearch());
      expect(onClose).toHaveBeenLastCalledWith(null);
    });
  });

  describe("表示中のデータからの導出", () => {
    it("行が削除されても、現在の一致は同じ行に追従する", () => {
      const rows = rowsWithIds();
      const { result, rerender } = renderSearch(rows);
      act(() => result.current.handleSearch("hit"));
      act(() => result.current.handleNextSearch());
      rerender({ rows: rows.slice(1), extra: {} });
      expect(result.current.matchedItemPositions).toHaveLength(2);
      expect(current(result)).toEqual({ rowIdx: 0, colIdx: 1 });
    });

    it("現在の一致が編集で一致しなくなると、次の一致が現在になる", () => {
      const rows = rowsWithIds();
      const { result, rerender } = renderSearch(rows);
      act(() => result.current.handleSearch("hit"));
      rerender({ rows: [{ ...rows[0], col0: "none" }, rows[1], rows[2]], extra: {} });
      expect(current(result)).toEqual({ rowIdx: 1, colIdx: 1 });
    });

    it("一致が無いと「見つかりません」になり、前の検索の一致は残らない", () => {
      const { result } = renderSearch(rowsWithIds());
      act(() => result.current.handleSearch("hit"));
      expect(result.current.statusMessage).toBeUndefined();
      act(() => result.current.handleSearch("zzz"));
      expect(result.current.matchedItemPositions).toEqual([]);
      expect(result.current.statusMessage).toBe("見つかりません");
      expect(result.current.getHighlight(0, 0)).toBeUndefined();
    });

    it("現在の一致とそれ以外の一致を区別して返す", () => {
      const { result } = renderSearch(rowsWithIds());
      act(() => result.current.handleSearch("hit"));
      expect(result.current.getHighlight(0, 0)).toBe("current");
      expect(result.current.getHighlight(1, 1)).toBe("match");
      expect(result.current.getHighlight(0, 1)).toBeUndefined();
    });

    it("大文字小文字の区別を切り替えると一致が変わる", () => {
      const { result } = renderSearch(rowsWithIds());
      act(() => result.current.handleSearch("hit"));
      act(() => result.current.setOptions({ caseSensitive: true, wholeCell: false }));
      expect(result.current.matchedItemPositions).toEqual([
        { rowIdx: 0, colIdx: 0 },
        { rowIdx: 2, colIdx: 0 },
      ]);
    });
  });

  describe("置換", () => {
    it("置換すると現在の一致のセルだけを置き換え、次の一致へ移る", () => {
      const onReplaceCells = vi.fn();
      const { result } = renderSearch(rowsWithIds(), { onReplaceCells });
      act(() => result.current.handleSearch("hit"));
      act(() => result.current.handleReplace("hit!"));
      expect(onReplaceCells).toHaveBeenLastCalledWith([{ rowIdx: 0, colIdx: 0, value: "hit!" }]);
      expect(current(result)).toEqual({ rowIdx: 1, colIdx: 1 });
      expect(mockScrollToRow).toHaveBeenLastCalledWith(1, 1);
    });

    it("すべて置換すると1回でまとめて通知し、件数を表示する", () => {
      const onReplaceCells = vi.fn();
      const { result } = renderSearch(rowsWithIds(), { onReplaceCells });
      act(() => result.current.handleSearch("hit"));
      act(() => result.current.handleReplaceAll("ok"));
      expect(onReplaceCells).toHaveBeenCalledTimes(1);
      expect(onReplaceCells).toHaveBeenLastCalledWith([
        { rowIdx: 0, colIdx: 0, value: "ok" },
        { rowIdx: 1, colIdx: 1, value: "ok" },
        { rowIdx: 2, colIdx: 0, value: "ok" },
      ]);
      expect(result.current.statusMessage).toBe("3件のセルを置換しました");
    });

    it("一致が無ければ置換しない", () => {
      const onReplaceCells = vi.fn();
      const { result } = renderSearch(rowsWithIds(), { onReplaceCells });
      act(() => result.current.handleSearch("zzz"));
      act(() => result.current.handleReplace("ok"));
      act(() => result.current.handleReplaceAll("ok"));
      expect(onReplaceCells).not.toHaveBeenCalled();
    });

    it("置換欄付きで開くかを指定できる", () => {
      const { result } = renderSearch(rowsWithIds());
      act(() => result.current.openSearch(true));
      expect(result.current.searchOpen).toBe(true);
      expect(result.current.replaceRequested).toBe(true);
    });
  });
});
