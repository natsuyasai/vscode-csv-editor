import { FC } from "react";
// 見た目と数値の書式は通常モードのステータスバーに合わせる
import styles from "../../components/status-bar/StatusBar.module.scss";
import { formatStatNumber } from "../../utilities/selectionStats";

export interface LargeStatusBarProps {
  /** 表示している行数（ソート・フィルタ後） */
  rowCount: number;
  columnCount: number;
  /** ソートまたはフィルタを適用中か */
  viewApplied: boolean;
  /** 選択しているセル数 */
  selectedCellCount: number;
}

/**
 * 大容量モードの表の下の行数・列数と選択セル数。
 * 通常モードの StatusBar は全行の内容から選択範囲を集計するため使わない
 * （大容量モードは未取得の行があるので、合計・平均は出さずセル数だけを出す）
 */
export const LargeStatusBar: FC<LargeStatusBarProps> = ({
  rowCount,
  columnCount,
  viewApplied,
  selectedCellCount,
}) => (
  <div className={styles.statusBar} role="group" aria-label="ステータスバー">
    <span>{`${viewApplied ? "表示 " : ""}${String(rowCount)} 行 × ${String(columnCount)} 列`}</span>
    {selectedCellCount > 1 && (
      <span className={styles.selection}>
        <span>{`選択: ${formatStatNumber(selectedCellCount)} セル`}</span>
      </span>
    )}
  </div>
);
