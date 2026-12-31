import { useMemo, useState, useCallback } from "react";

interface UseHistoryOptions {
  maxHistorySize?: number;
}

/** 履歴の1件。change は、その変更で行・列の並びがどう変わったかなど、データのほかに戻すもの */
interface HistoryEntry<T, C> {
  data: T;
  change?: C;
}

/** 元に戻す・やり直しで change を反映する。履歴の反対側に残す change を返す */
type ApplyChange<C> = (change: C) => C;

export function useHistory<T, C = never>(
  setData: (data: T) => void,
  options: UseHistoryOptions = {}
) {
  const { maxHistorySize = 50 } = options;

  const [history, setHistory] = useState<HistoryEntry<T, C>[]>([]);
  const [redoHistory, setRedoHistory] = useState<HistoryEntry<T, C>[]>([]);

  const isEnabledUndo = useMemo(() => history.length > 0, [history]);
  const isEnabledRedo = useMemo(() => redoHistory.length > 0, [redoHistory]);

  const setDataAndPushHistory = useCallback(
    (newData: T, currentData: T, change?: C) => {
      setHistory((prevHistory) => {
        const newHistory = [...prevHistory, { data: currentData, change }];
        // 履歴サイズの上限管理
        if (newHistory.length > maxHistorySize) {
          return newHistory.slice(-maxHistorySize);
        }
        return newHistory;
      });

      // 新しい変更が行われた場合、redo履歴をクリア
      setRedoHistory([]);
      setData(newData);
    },
    [setData, maxHistorySize]
  );

  const undo = useCallback(
    (currentData: T, applyChange?: ApplyChange<C>) => {
      const lastItem = history.at(-1);
      if (lastItem === undefined) {
        return;
      }
      const change = reflect(lastItem.change, applyChange);

      setRedoHistory((prevRedoHistory) => [...prevRedoHistory, { data: currentData, change }]);
      setHistory(history.slice(0, -1));
      setData(lastItem.data);
    },
    [history, setData]
  );

  const redo = useCallback(
    (currentData: T, applyChange?: ApplyChange<C>) => {
      const lastItem = redoHistory.at(-1);
      if (lastItem === undefined) {
        return;
      }
      const change = reflect(lastItem.change, applyChange);

      setHistory((prevHistory) => [...prevHistory, { data: currentData, change }]);
      setRedoHistory(redoHistory.slice(0, -1));
      setData(lastItem.data);
    },
    [redoHistory, setData]
  );

  const clearHistory = useCallback(() => {
    setHistory([]);
    setRedoHistory([]);
  }, []);

  return {
    setDataAndPushHistory,
    undo,
    redo,
    clearHistory,
    isEnabledUndo,
    isEnabledRedo,
  };
}

const reflect = <C>(change: C | undefined, applyChange?: ApplyChange<C>): C | undefined =>
  change === undefined || applyChange === undefined ? change : applyChange(change);
