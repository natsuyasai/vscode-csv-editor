import { FC, useDeferredValue, useMemo } from "react";
import type { CellRange } from "@/utilities/cellRange";
import { computeSelectionStats, formatStatNumber } from "@/utilities/selectionStats";
import styles from "./StatusBar.module.scss";

export interface StatusBarProps {
  /** 表示中の行（ソート・フィルター後の並び） */
  rows: ReadonlyArray<Record<string, string>>;
  totalRowCount: number;
  columnCount: number;
  isFiltering: boolean;
  /** 選択範囲（表示位置）。選択がなければ null */
  selection: CellRange | null;
  /** 操作の結果の一時的な案内（コピーしたセルの数など）。なければ表示しない */
  message?: string | null;
}

export const StatusBar: FC<StatusBarProps> = ({
  rows,
  totalRowCount,
  columnCount,
  isFiltering,
  selection,
  message = null,
}) => {
  // 大きな選択の集計は、選択の表示を待たせないよう後回しにする
  const deferredSelection = useDeferredValue(selection);
  const stats = useMemo(
    () => (deferredSelection === null ? null : computeSelectionStats(deferredSelection, rows)),
    [deferredSelection, rows]
  );
  const rowCountText = isFiltering ? `${rows.length} / ${totalRowCount}` : `${totalRowCount}`;

  return (
    <div className={styles.statusBar} role="group" aria-label="ステータスバー">
      <span>{`${rowCountText} 行 × ${columnCount} 列`}</span>
      {message !== null && (
        <span role="status" className={styles.message}>
          {message}
        </span>
      )}
      {stats !== null && stats.cellCount > 1 && (
        <span className={styles.selection}>
          <span>{`選択: ${formatStatNumber(stats.cellCount)} セル`}</span>
          {stats.average !== null && (
            <>
              <span>{`数値の個数: ${formatStatNumber(stats.numericCount)}`}</span>
              <span>{`合計: ${formatStatNumber(stats.sum)}`}</span>
              <span>{`平均: ${formatStatNumber(stats.average)}`}</span>
            </>
          )}
        </span>
      )}
    </div>
  );
};
