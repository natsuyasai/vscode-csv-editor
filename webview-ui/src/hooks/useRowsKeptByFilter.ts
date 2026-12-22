import { filterFn_includesString } from "@tanstack/react-table";
import { useCallback, useState } from "react";

/**
 * 追加した行は、絞り込みの条件を変えるまでフィルターに一致しなくても表示する（表計算ソフトと同じ）。
 * 列の filterFn に使い、条件を変えるときは releaseKeptRows を呼ぶ
 */
export const useRowsKeptByFilter = () => {
  // filterFn は行モデルの計算中に呼ばれる。中身は行の追加と同じタイミングで書き換える
  const [keptRowIds] = useState(() => new Set<string>());
  const [filterFn] = useState<typeof filterFn_includesString>(() =>
    Object.assign(
      (...args: Parameters<typeof filterFn_includesString>) =>
        keptRowIds.has(args[0].id) || filterFn_includesString(...args),
      filterFn_includesString
    )
  );
  const keepRows = useCallback(
    (rowIds: readonly string[]) => rowIds.forEach((rowId) => keptRowIds.add(rowId)),
    [keptRowIds]
  );
  const releaseKeptRows = useCallback(() => keptRowIds.clear(), [keptRowIds]);

  return { filterFn, keepRows, releaseKeptRows };
};
