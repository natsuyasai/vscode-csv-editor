import { useCallback, useMemo, useRef, useState } from "react";
import { ROW_ID_KEY } from "@/types";
import {
  buildReplacements,
  DEFAULT_SEARCH_OPTIONS,
  findMatches,
  indexAfter,
  indexAtOrAfter,
  indexBefore,
  type CellReplacement,
  type SearchOptions,
  type SearchPosition,
} from "@/utilities/tableSearch";

export type { SearchPosition };

export type SearchHighlight = "current" | "match";

export interface UseTableSearchOptions {
  /** 検索の開始位置（フォーカス中のセル）。表示位置 */
  startPosition?: { row: number; col: number } | null;
  /** 表示している列数。指定すると、それより後ろの列は検索しない */
  columnCount?: number;
  /** 検索を閉じるときに、移動先となる現在の一致を通知する（移動しないときは null） */
  onClose?: (match: SearchPosition | null) => void;
  /** 置換で値が変わるセル（表示位置）をまとめて反映する */
  onReplaceCells?: (cells: CellReplacement[]) => void;
}

/** 現在の一致を数える基準の位置。行の追加・削除や並び替えに追従できるよう行IDも持つ */
interface Cursor extends SearchPosition {
  rowId?: unknown;
}

const ORIGIN: SearchPosition = { rowIdx: 0, colIdx: 0 };

const toKey = (row: number, col: number) => `${row}-${col}`;

/** 同じ条件の検索は1回だけ走査する（操作時の移動先の計算と描画で結果を共有する） */
const createMatchFinder = (rows: Array<Record<string, unknown>>, columnCount?: number) => {
  let last: { key: string; matches: SearchPosition[] } | null = null;
  return (query: string, options: SearchOptions) => {
    const key = JSON.stringify([query, options.caseSensitive, options.wholeCell]);
    if (last?.key !== key) {
      last = { key, matches: findMatches(rows, query, options, columnCount) };
    }
    return last.matches;
  };
};

/**
 * テーブル検索・置換のカスタムフック
 *
 * 検索対象・検索結果の位置はすべて「表示位置」(ソート・フィルター後の並び)で扱う。
 * 一致位置は保持せず、表示中のデータと検索語から導出するため、編集や行の削除に追従する。
 * 検索中はフォーカスを検索欄に残すので、ここではセルを選択せずスクロールだけを行う。
 *
 * @param viewRows - 検索対象の行データ（表示されている並び＝ソート・フィルター後）
 * @param scrollToMatchCell - 表示位置のセルへスクロールする関数（仮想スクローラ経由で個別の行高さが反映される）
 */
export const useTableSearch = <TData extends Record<string, unknown>>(
  viewRows: TData[],
  scrollToMatchCell: (viewRowIdx: number, colIdx: number) => void,
  { startPosition = null, columnCount, onClose, onReplaceCells }: UseTableSearchOptions = {}
) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [replaceRequested, setReplaceRequested] = useState(false);
  const [query, setQuery] = useState("");
  const [options, setOptionsState] = useState<SearchOptions>(DEFAULT_SEARCH_OPTIONS);
  const [cursor, setCursor] = useState<Cursor | null>(null);
  const [replacedCount, setReplacedCount] = useState<number | null>(null);
  /** 直近の検索操作の時点の開始位置。これと異なれば、検索中にフォーカスが移されている */
  const seenStartRef = useRef<UseTableSearchOptions["startPosition"]>(null);

  const find = useMemo(() => createMatchFinder(viewRows, columnCount), [viewRows, columnCount]);
  const matches = find(query, options);

  const toCursor = useCallback(
    (position: SearchPosition): Cursor => ({
      ...position,
      rowId: viewRows[position.rowIdx]?.[ROW_ID_KEY],
    }),
    [viewRows]
  );
  const resolveCursor = useCallback(
    ({ rowId, rowIdx, colIdx }: Cursor): SearchPosition => {
      if (rowId === undefined || viewRows[rowIdx]?.[ROW_ID_KEY] === rowId) {
        return { rowIdx, colIdx };
      }
      const found = viewRows.findIndex((row) => row[ROW_ID_KEY] === rowId);
      // 行が削除された（絞り込まれた）場合は、同じ表示位置の行の先頭から数える
      return found === -1 ? { rowIdx, colIdx: 0 } : { rowIdx: found, colIdx };
    },
    [viewRows]
  );

  const currentIndex = useMemo(
    () => Math.max(indexAtOrAfter(matches, cursor ? resolveCursor(cursor) : ORIGIN), 0),
    [matches, cursor, resolveCursor]
  );
  const currentMatch = matches[currentIndex] ?? null;
  const matchKeys = useMemo(
    () => new Set(matches.map((match) => toKey(match.rowIdx, match.colIdx))),
    [matches]
  );

  const getHighlight = useCallback(
    (row: number, col: number): SearchHighlight | undefined => {
      if (!matchKeys.has(toKey(row, col))) {
        return undefined;
      }
      return currentMatch?.rowIdx === row && currentMatch.colIdx === col ? "current" : "match";
    },
    [matchKeys, currentMatch]
  );

  /** 検索中に別のセルへフォーカスが移されていれば、その表示位置 */
  const movedPosition = (): SearchPosition | null =>
    startPosition !== null && startPosition !== seenStartRef.current
      ? { rowIdx: startPosition.row, colIdx: startPosition.col }
      : null;

  const moveCursor = (position: SearchPosition) => {
    seenStartRef.current = startPosition;
    setCursor(toCursor(position));
  };

  const scrollToMatch = (found: SearchPosition[], index: number) => {
    const match = found[index];
    if (match) {
      scrollToMatchCell(match.rowIdx, match.colIdx);
    }
  };

  const goTo = (index: number) => {
    setReplacedCount(null);
    moveCursor(matches[index]);
    scrollToMatch(matches, index);
  };

  const handleSearch = (text: string) => {
    const nextQuery = text.trim();
    setQuery(nextQuery);
    setReplacedCount(null);
    if (nextQuery === "") {
      return;
    }
    const startCell = startPosition
      ? { rowIdx: startPosition.row, colIdx: startPosition.col }
      : ORIGIN;
    const anchor = movedPosition() ?? (cursor ? resolveCursor(cursor) : startCell);
    moveCursor(anchor);
    const found = find(nextQuery, options);
    scrollToMatch(found, indexAtOrAfter(found, anchor));
  };

  const setOptions = (nextOptions: SearchOptions) => {
    setOptionsState(nextOptions);
    setReplacedCount(null);
    const found = find(query, nextOptions);
    scrollToMatch(
      found,
      indexAtOrAfter(found, cursor ? resolveCursor(cursor) : (movedPosition() ?? ORIGIN))
    );
  };

  const handleNextSearch = () => {
    if (matches.length === 0) {
      return;
    }
    const moved = movedPosition();
    goTo(moved ? indexAfter(matches, moved) : (currentIndex + 1) % matches.length);
  };

  const handlePreviousSearch = () => {
    if (matches.length === 0) {
      return;
    }
    const moved = movedPosition();
    goTo(
      moved ? indexBefore(matches, moved) : (currentIndex - 1 + matches.length) % matches.length
    );
  };

  /** 現在の一致のセルを置換して次の一致へ移る */
  const handleReplace = (replacement: string) => {
    if (!currentMatch) {
      return;
    }
    const moved = movedPosition();
    if (moved) {
      // 別のセルへ移った直後は、置換する一致を示すだけにする
      goTo(indexAtOrAfter(matches, moved));
      return;
    }
    const cells = buildReplacements(viewRows, [currentMatch], query, replacement, options);
    goTo((currentIndex + 1) % matches.length);
    if (cells.length > 0) {
      onReplaceCells?.(cells);
    }
  };

  const handleReplaceAll = (replacement: string) => {
    if (matches.length === 0) {
      return;
    }
    const cells = buildReplacements(viewRows, matches, query, replacement, options);
    if (cells.length > 0) {
      onReplaceCells?.(cells);
    }
    setReplacedCount(cells.length);
  };

  const handleCloseSearch = () => {
    onClose?.(movedPosition() ? null : currentMatch);
    setSearchOpen(false);
    setQuery("");
    setCursor(null);
    setReplacedCount(null);
  };

  const openSearch = useCallback((withReplace = false) => {
    setReplaceRequested(withReplace);
    setSearchOpen(true);
  }, []);

  let statusMessage: string | undefined;
  if (replacedCount !== null) {
    statusMessage = `${replacedCount}件のセルを置換しました`;
  } else if (query !== "" && matches.length === 0) {
    statusMessage = "見つかりません";
  }

  return {
    searchOpen,
    replaceRequested,
    options,
    setOptions,
    matchedItemPositions: matches,
    searchedSelectedItemIdx: currentIndex,
    statusMessage,
    getHighlight,
    handleSearch,
    handleNextSearch,
    handlePreviousSearch,
    handleReplace,
    handleReplaceAll,
    handleCloseSearch,
    openSearch,
  };
};
